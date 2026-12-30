"""What the phone and the Bridge agree on: pairing codes, room keys, and the message and relay frame
formats. A line-by-line match of the phone's src/relay, checked against vectors it writes."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import struct
from dataclasses import dataclass

RELAY_ORIGIN = os.environ.get("OMNICHAT_RELAY_ORIGIN", "https://omni-relay.arcangelo.net")

BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"


def to_base32(data: bytes) -> str:
    """RFC 4648 base32 without padding."""
    bits = value = 0
    out = []
    for byte in data:
        value = (value << 8) | byte
        bits += 8
        while bits >= 5:
            out.append(BASE32[(value >> (bits - 5)) & 31])
            bits -= 5
    if bits:
        out.append(BASE32[(value << (5 - bits)) & 31])
    return "".join(out)


def from_base32(text: str) -> bytes | None:
    """None for anything that isn't canonical base32, including stray trailing bits."""
    bits = value = 0
    out = bytearray()
    for char in text:
        index = BASE32.find(char)
        if index < 0:
            return None
        value = ((value << 5) | index) & 0xFFFF
        bits += 5
        if bits >= 8:
            out.append((value >> (bits - 8)) & 0xFF)
            bits -= 8
    if bits >= 5 or value & ((1 << bits) - 1):
        return None
    return bytes(out)


def hkdf_sha256(ikm: bytes, salt: bytes, info: bytes, length: int) -> bytes:
    """RFC 5869, the same derivation the phone does with @noble/hashes."""
    prk = hmac.new(salt, ikm, hashlib.sha256).digest()
    out = b""
    block = b""
    counter = 1
    while len(out) < length:
        block = hmac.new(prk, block + info + bytes([counter]), hashlib.sha256).digest()
        out += block
        counter += 1
    return out[:length]


@dataclass(frozen=True)
class RoomKeys:
    #: Where both ends meet on the relay. Public to the relay, useless without the keys.
    room_id: str
    #: Proves to the relay that a socket belongs to this room. The relay stores only its hash.
    auth_token: str
    phone_key: bytes
    host_key: bytes


SALT = b"omnichat-relay-v1"


def room_keys(secret: bytes) -> RoomKeys:
    """Everything both ends need comes from the pairing secret, so the code is the only thing to share."""

    def derive(purpose: str, length: int) -> bytes:
        return hkdf_sha256(secret, SALT, purpose.encode(), length)

    return RoomKeys(
        room_id=derive("room id", 16).hex(),
        auth_token=derive("room auth", 32).hex(),
        phone_key=derive("phone to host", 32),
        host_key=derive("host to phone", 32),
    )


PAIRING_PREFIX = "omnichat-pair:v1:"
SECRET_LENGTH = 32
CODE_SECRET_LENGTH = 15
CODE_CHARACTERS = 24
# Digits that can't appear in a code, read as the letters people mistake them for.
LOOKALIKES = str.maketrans({"0": "O", "1": "I", "8": "B"})


class PairingCodeError(ValueError):
    pass


def create_pairing_secret() -> bytes:
    """The secret behind the QR code. It never goes through the relay."""
    return secrets.token_bytes(SECRET_LENGTH)


def pairing_code(secret: bytes) -> str:
    """What the QR code holds."""
    return PAIRING_PREFIX + to_base32(secret)


def typed_code(secret: bytes) -> str:
    """The secret for typing by hand, in groups of four."""
    text = to_base32(secret)
    return "-".join(text[i:i + 4] for i in range(0, len(text), 4))


def read_pairing_code(text: str) -> bytes:
    """Accepts a QR code's text or a typed code, forgiving case, spaces, dashes and lookalike digits."""
    code = text.strip()
    if code.lower().startswith("omnichat-pair:"):
        if not code.startswith(PAIRING_PREFIX):
            raise PairingCodeError("This pairing code needs a newer version of OmniChat Bridge.")
        code = code[len(PAIRING_PREFIX):]
    code = "".join(code.split()).replace("-", "").upper().translate(LOOKALIKES)
    if any(char not in BASE32 for char in code):
        raise PairingCodeError("That is not an OmniChat pairing code: it has characters OmniChat never shows.")
    secret = from_base32(code)
    if secret is None or len(secret) not in (SECRET_LENGTH, CODE_SECRET_LENGTH):
        raise PairingCodeError(f"The code in OmniChat has {CODE_CHARACTERS} characters; this one has {len(code)}.")
    return secret


MESSAGE_TYPES = {"req", "fetch", "res", "sub", "unsub", "event", "status"}


class RelayMessageError(ValueError):
    pass


def encode_message(message: dict) -> bytes:
    """header length | JSON header | raw body. The body stays raw so images and audio skip base64."""
    header = {key: value for key, value in message.items() if key != "body"}
    header_bytes = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode()
    return struct.pack(">I", len(header_bytes)) + header_bytes + message.get("body", b"")


def decode_message(data: bytes) -> dict:
    if len(data) < 4:
        raise RelayMessageError("Unreadable relay message")
    (header_length,) = struct.unpack_from(">I", data)
    if 4 + header_length > len(data):
        raise RelayMessageError("Unreadable relay message")
    try:
        header = json.loads(data[4:4 + header_length])
    except ValueError:
        raise RelayMessageError("Unreadable relay message") from None
    if not isinstance(header, dict) or header.get("t") not in MESSAGE_TYPES:
        raise RelayMessageError("Unknown relay message")
    body = data[4 + header_length:]
    if body or header["t"] == "event":
        header["body"] = bytes(body)
    return header


def room_url(origin: str, room_id: str, role: str) -> str:
    socket_origin = "ws" + origin[4:] if origin.startswith("http") else origin
    return f"{socket_origin}/v1/rooms/{room_id}?role={role}"


def write_envelope(peer: int, frame: bytes) -> bytes:
    """Binary relay frames name the peer they're for (sent by the Bridge) or from (delivered to it)."""
    return struct.pack(">I", peer) + frame


def read_envelope(data: bytes) -> tuple[int, bytes]:
    if len(data) < 4:
        raise ValueError("Unreadable relay frame")
    return struct.unpack_from(">I", data)[0], bytes(data[4:])


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_peer(peer: object) -> bool:
    return isinstance(peer, dict) and _is_int(peer.get("id")) and peer.get("role") in ("host", "phone")


def parse_control(text: str) -> dict | None:
    """The relay's JSON text frames, or None for anything malformed."""
    try:
        value = json.loads(text)
    except ValueError:
        return None
    if not isinstance(value, dict):
        return None
    kind = value.get("type")
    if kind == "auth":
        ok = isinstance(value.get("token"), str)
    elif kind == "ready":
        peers = value.get("peers")
        ok = _is_int(value.get("you")) and isinstance(peers, list) and all(_is_peer(peer) for peer in peers)
    elif kind == "joined":
        ok = _is_peer(value.get("peer"))
    elif kind == "left":
        ok = _is_int(value.get("peer"))
    elif kind == "error":
        ok = isinstance(value.get("code"), str)
    else:
        ok = False
    return value if ok else None
