"""One end of the encrypted channel between the phone and the Bridge, a port of src/relay/session.ts.

Frame: version | kind | 24-byte nonce | XChaCha20-Poly1305(seq | content)

Each connection starts with a hello each way carrying a fresh X25519 public key, sealed with the
pairing keys so only the paired phone and computer can make one. The session keys come from the
shared secret of those two keys mixed with the pairing keys, and are forgotten when the connection
ends: someone who recorded the traffic can't read it later, even with the pairing secret. Each
direction has its own key and seq must keep rising, so the relay can't reflect, replay or reorder
frames, and frames from an older connection won't open in the new one.
"""

from __future__ import annotations

import hashlib
import os
import struct
from typing import NamedTuple

from nacl.bindings import (
    crypto_aead_xchacha20poly1305_ietf_decrypt,
    crypto_aead_xchacha20poly1305_ietf_encrypt,
    crypto_scalarmult,
    crypto_scalarmult_base,
)
from nacl.exceptions import CryptoError

from .protocol import RoomKeys, hkdf_sha256

#: Bodies above this are split, so no relay frame gets near WebSocket size limits.
PART_SIZE = 256 * 1024
MAX_MESSAGE = 32 * 1024 * 1024
MAX_PENDING_MESSAGES = 8
VERSION = 2
HELLO, WHOLE, PART = 0, 1, 2
NONCE = 24
NO_SESSION = bytes(32)
CONTEXT = b"omnichat/v2"
SESSION_KEYS = b"omnichat session keys"


class SessionError(ValueError):
    pass


class Opened(NamedTuple):
    type: str  # hello, ready, data, pending or ignored
    reply: bytes = b""
    body: bytes = b""


def derive_session_keys(shared: bytes, phone_public: bytes, host_public: bytes, keys: RoomKeys) -> tuple[bytes, bytes, bytes]:
    """The session id and the two direction keys for one connection.
    The pairing keys stay in the mix, so this is never weaker than the pairing alone."""
    session_id = hashlib.sha256(phone_public + host_public).digest()
    derived = hkdf_sha256(shared + keys.phone_key + keys.host_key, session_id, SESSION_KEYS, 64)
    return session_id, derived[:32], derived[32:]


class Session:
    def __init__(self, keys: RoomKeys, role: str):
        self.keys = keys
        self.role = role
        self.ready = False
        self._pairing_send_key = keys.phone_key if role == "phone" else keys.host_key
        self._pairing_receive_key = keys.host_key if role == "phone" else keys.phone_key
        self._send_key: bytes | None = None
        self._receive_key: bytes | None = None
        self._session_id = NO_SESSION
        self._send_seq = 0
        self._receive_seq = 0
        self._own_secret: bytes | None = None
        self._next_message_id = 1
        self._parts: dict[int, dict] = {}

    def start(self) -> bytes:
        """Phone only: begins a handshake, on connect and whenever the Bridge comes back online."""
        if self.role != "phone":
            raise SessionError("Only the phone starts a session")
        self.ready = False
        self._own_secret = os.urandom(32)
        return self._seal_frame(HELLO, 0, crypto_scalarmult_base(self._own_secret), NO_SESSION)

    def seal(self, body: bytes, part_size: int = PART_SIZE) -> list[bytes]:
        if not self.ready:
            raise SessionError("Session is not ready")
        if len(body) <= part_size:
            self._send_seq += 1
            return [self._seal_frame(WHOLE, self._send_seq, body, self._session_id)]
        message_id = self._next_message_id
        self._next_message_id += 1
        count = -(-len(body) // part_size)
        frames = []
        for index in range(count):
            header = struct.pack(">IHH", message_id, index, count)
            self._send_seq += 1
            chunk = body[index * part_size:(index + 1) * part_size]
            frames.append(self._seal_frame(PART, self._send_seq, header + chunk, self._session_id))
        return frames

    def open(self, frame: bytes) -> Opened:
        if len(frame) < 2 + NONCE + 16 or frame[0] != VERSION:
            raise SessionError("Unreadable frame")
        kind = frame[1]
        if kind == HELLO:
            return self._receive_hello(self._open_frame(frame, NO_SESSION)[1])
        seq, content = self._open_frame(frame, self._session_id)
        if not self.ready:
            raise SessionError("Session is not ready")
        if seq <= self._receive_seq:
            raise SessionError("Replayed frame")
        self._receive_seq = seq
        if kind == WHOLE:
            return Opened("data", body=content)
        if kind == PART:
            return self._receive_part(content)
        raise SessionError("Unknown frame kind")

    def _receive_hello(self, their_public: bytes) -> Opened:
        if len(their_public) != 32:
            raise SessionError("Unreadable hello")
        if self.role == "host":
            own_secret = os.urandom(32)
            own_public = crypto_scalarmult_base(own_secret)
            self._begin(their_public, own_public, self._shared(own_secret, their_public))
            return Opened("hello", reply=self._seal_frame(HELLO, 0, own_public, NO_SESSION))
        # A hello we didn't ask for is either stale or replayed by the relay.
        if self._own_secret is None:
            return Opened("ignored")
        own_public = crypto_scalarmult_base(self._own_secret)
        self._begin(own_public, their_public, self._shared(self._own_secret, their_public))
        self._own_secret = None
        return Opened("ready")

    @staticmethod
    def _shared(own_secret: bytes, their_public: bytes) -> bytes:
        try:
            return crypto_scalarmult(own_secret, their_public)
        except (CryptoError, RuntimeError):
            # libsodium refuses keys that would give an all-zero secret.
            raise SessionError("Unusable key in hello") from None

    def _begin(self, phone_public: bytes, host_public: bytes, shared: bytes) -> None:
        session_id, phone_to_host, host_to_phone = derive_session_keys(shared, phone_public, host_public, self.keys)
        self._send_key = phone_to_host if self.role == "phone" else host_to_phone
        self._receive_key = host_to_phone if self.role == "phone" else phone_to_host
        self._session_id = session_id
        self._send_seq = self._receive_seq = 0
        self._parts.clear()
        self.ready = True

    def _receive_part(self, content: bytes) -> Opened:
        if len(content) < 8:
            raise SessionError("Unreadable part")
        message_id, index, count = struct.unpack_from(">IHH", content)
        if count < 2 or index >= count:
            raise SessionError("Unreadable part")
        message = self._parts.get(message_id)
        if message is None:
            if len(self._parts) >= MAX_PENDING_MESSAGES:
                del self._parts[next(iter(self._parts))]
            message = self._parts[message_id] = {"count": count, "size": 0, "received": {}}
        if message["count"] != count:
            raise SessionError("Unreadable part")
        data = content[8:]
        if index not in message["received"]:
            message["size"] += len(data)
        if message["size"] > MAX_MESSAGE:
            del self._parts[message_id]
            raise SessionError("Message too large")
        message["received"][index] = data
        if len(message["received"]) < count:
            return Opened("pending")
        del self._parts[message_id]
        return Opened("data", body=b"".join(message["received"][i] for i in range(count)))

    def _seal_frame(self, kind: int, seq: int, content: bytes, session_id: bytes) -> bytes:
        head = bytes([VERSION, kind])
        nonce = os.urandom(NONCE)
        key = self._pairing_send_key if kind == HELLO else self._send_key
        sealed = crypto_aead_xchacha20poly1305_ietf_encrypt(struct.pack(">Q", seq) + content, self._aad(head, self.role, session_id), nonce, key)
        return head + nonce + sealed

    def _open_frame(self, frame: bytes, session_id: bytes) -> tuple[int, bytes]:
        head, nonce = frame[:2], frame[2:2 + NONCE]
        sender = "host" if self.role == "phone" else "phone"
        key = self._pairing_receive_key if head[1] == HELLO else self._receive_key
        if key is None:
            raise SessionError("Session is not ready")
        try:
            plaintext = crypto_aead_xchacha20poly1305_ietf_decrypt(frame[2 + NONCE:], self._aad(head, sender, session_id), nonce, key)
        except CryptoError:
            raise SessionError("Frame did not open") from None
        return struct.unpack_from(">Q", plaintext)[0], plaintext[8:]

    @staticmethod
    def _aad(head: bytes, sender: str, session_id: bytes) -> bytes:
        return CONTEXT + head + (b"\x00" if sender == "phone" else b"\x01") + session_id
