from __future__ import annotations

import hashlib
import unittest

from nacl.bindings import crypto_aead_xchacha20poly1305_ietf_decrypt
from nacl.exceptions import CryptoError

from omnichat_bridge.protocol import create_pairing_secret, room_keys
from omnichat_bridge.session import Session, SessionError


def pair(keys=None):
    keys = keys or room_keys(create_pairing_secret())
    phone, host = Session(keys, "phone"), Session(keys, "host")
    answer = host.open(phone.start())
    assert answer.type == "hello"
    assert phone.open(answer.reply).type == "ready"
    return keys, phone, host


class SessionTests(unittest.TestCase):
    def test_handshake_then_both_directions(self):
        _, phone, host = pair()
        [frame] = phone.seal(b"from the phone")
        self.assertEqual(host.open(frame).body, b"from the phone")
        [frame] = host.seal(b"from the computer")
        self.assertEqual(phone.open(frame).body, b"from the computer")

    def test_recorded_traffic_stays_private_if_pairing_leaks(self):
        keys = room_keys(create_pairing_secret())
        phone, host = Session(keys, "phone"), Session(keys, "host")
        phone_hello = phone.start()
        answer = host.open(phone_hello)
        phone.open(answer.reply)
        [recorded] = phone.seal(b"a private message")

        # With the pairing secret and a recording, both hellos open and the session id can be rebuilt,
        # but the data was sealed with a key that only ever existed during that connection.
        def unseal(frame, key, sender, session_id):
            aad = b"omnichat/v2" + frame[:2] + bytes([sender]) + session_id
            return crypto_aead_xchacha20poly1305_ietf_decrypt(frame[26:], aad, frame[2:26], key)

        no_session = bytes(32)
        phone_public = unseal(phone_hello, keys.phone_key, 0, no_session)[8:]
        host_public = unseal(answer.reply, keys.host_key, 1, no_session)[8:]
        session_id = hashlib.sha256(phone_public + host_public).digest()
        with self.assertRaises(CryptoError):
            unseal(recorded, keys.phone_key, 0, session_id)
        self.assertEqual(host.open(recorded).body, b"a private message")

    def test_fresh_keys_every_connection(self):
        keys, phone, host = pair()
        [first] = phone.seal(b"same words")
        pair(keys)
        phone_again, host_again = Session(keys, "phone"), Session(keys, "host")
        phone_again.open(host_again.open(phone_again.start()).reply)
        [second] = phone_again.seal(b"same words")
        self.assertNotEqual(first[26:], second[26:])
        with self.assertRaises(SessionError):
            host_again.open(first)

    def test_refuses_to_seal_before_handshake(self):
        with self.assertRaises(SessionError):
            Session(room_keys(create_pairing_secret()), "host").seal(b"too early")

    def test_rejects_tampering(self):
        _, phone, host = pair()
        [frame] = phone.seal(b"hello")
        changed = bytearray(frame)
        changed[-1] ^= 1
        with self.assertRaises(SessionError):
            host.open(bytes(changed))

    def test_rejects_replay(self):
        _, phone, host = pair()
        [frame] = phone.seal(b"once")
        host.open(frame)
        with self.assertRaises(SessionError):
            host.open(frame)

    def test_rejects_reflection(self):
        _, phone, _ = pair()
        [frame] = phone.seal(b"to the computer")
        with self.assertRaises(SessionError):
            phone.open(frame)

    def test_rejects_frames_from_an_earlier_session(self):
        _, phone, host = pair()
        [old] = phone.seal(b"old")
        answer = host.open(phone.start())
        phone.open(answer.reply)
        with self.assertRaises(SessionError):
            host.open(old)

    def test_other_pairing_cannot_open(self):
        _, phone, _ = pair()
        _, _, stranger = pair()
        [frame] = phone.seal(b"not for you")
        with self.assertRaises(SessionError):
            stranger.open(frame)

    def test_ignores_unrequested_hello(self):
        keys, phone, _ = pair()
        other_phone, other_host = Session(keys, "phone"), Session(keys, "host")
        hello = other_host.open(other_phone.start())
        self.assertEqual(phone.open(hello.reply).type, "ignored")

    def test_splits_large_bodies(self):
        _, phone, host = pair()
        body = bytes(i % 251 for i in range(70_000))
        frames = host.seal(body, 32 * 1024)
        self.assertEqual(len(frames), 3)
        results = [phone.open(frame) for frame in frames]
        self.assertEqual([r.type for r in results[:2]], ["pending", "pending"])
        self.assertEqual(results[2].body, body)

    def test_unreadable_frames(self):
        _, _, host = pair()
        for frame in (b"", b"\x02\x01" + bytes(10), b"\x01\x01" + bytes(60)):
            with self.assertRaises(SessionError):
                host.open(frame)


if __name__ == "__main__":
    unittest.main()
