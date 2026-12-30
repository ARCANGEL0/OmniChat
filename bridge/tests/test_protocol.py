from __future__ import annotations

import importlib.util
import json
import unittest
from pathlib import Path

from omnichat_bridge import protocol
from omnichat_bridge.protocol import (
    PairingCodeError,
    RelayMessageError,
    decode_message,
    encode_message,
    from_base32,
    pairing_code,
    parse_control,
    read_envelope,
    read_pairing_code,
    room_keys,
    room_url,
    to_base32,
    typed_code,
    write_envelope,
)

VECTORS = json.loads((Path(__file__).parent / "vectors.json").read_text())


def message_from_vector(vector: dict) -> dict:
    message = dict(vector)
    if "body" in message:
        message["body"] = bytes.fromhex(message["body"])
    return message


class VectorTests(unittest.TestCase):
    def test_base32(self):
        for vector in VECTORS["base32"]:
            data = bytes.fromhex(vector["hex"])
            self.assertEqual(to_base32(data), vector["text"])
            self.assertEqual(from_base32(vector["text"]), data)

    def test_room_keys(self):
        for vector in VECTORS["roomKeys"]:
            keys = room_keys(bytes.fromhex(vector["secret"]))
            self.assertEqual(keys.room_id, vector["roomId"])
            self.assertEqual(keys.auth_token, vector["authToken"])
            self.assertEqual(keys.phone_key.hex(), vector["phoneKey"])
            self.assertEqual(keys.host_key.hex(), vector["hostKey"])

    def test_pairing_codes(self):
        for vector in VECTORS["pairing"]:
            secret = bytes.fromhex(vector["secret"])
            self.assertEqual(pairing_code(secret), vector["qr"])
            self.assertEqual(typed_code(secret), vector["typed"])
            self.assertEqual(read_pairing_code(vector["qr"]), secret)
            self.assertEqual(read_pairing_code(vector["typed"]), secret)

    def test_messages(self):
        for vector in VECTORS["messages"]:
            message = message_from_vector(vector["message"])
            encoded = bytes.fromhex(vector["encoded"])
            self.assertEqual(encode_message(message), encoded)
            self.assertEqual(decode_message(encoded), message)

    def test_envelopes(self):
        for vector in VECTORS["envelopes"]:
            frame = bytes.fromhex(vector["frame"])
            encoded = bytes.fromhex(vector["encoded"])
            self.assertEqual(write_envelope(vector["peer"], frame), encoded)
            self.assertEqual(read_envelope(encoded), (vector["peer"], frame))


class PairingCodeTests(unittest.TestCase):
    def test_typed_code_forgives_case_separators_and_lookalikes(self):
        expected = read_pairing_code("OIBA-OIBA-OIBA-OIBA-OIBA-OIBA")
        self.assertEqual(len(expected), 15)
        self.assertEqual(read_pairing_code("  018a 0ib a-01ba-oiba oiba OIBA \n"), expected)

    def test_wrong_length_names_24_characters(self):
        with self.assertRaises(PairingCodeError) as caught:
            read_pairing_code("OIBA-OIBA-OIBA")
        self.assertIn("24", str(caught.exception))

    def test_rejects_characters_outside_the_code(self):
        with self.assertRaises(PairingCodeError):
            read_pairing_code("OIBA-OIBA-OIBA-OIBA-OIBA-OIB!")

    def test_newer_prefix_asks_for_update(self):
        with self.assertRaises(PairingCodeError) as caught:
            read_pairing_code("omnichat-pair:v2:" + "A" * 52)
        self.assertIn("newer version", str(caught.exception))

    def test_new_qr_secrets_are_32_bytes(self):
        secret = protocol.create_pairing_secret()
        self.assertEqual(len(secret), 32)
        self.assertEqual(read_pairing_code(pairing_code(secret)), secret)


class MessageTests(unittest.TestCase):
    def test_rejects_unreadable_messages(self):
        for data in (b"", b"\x00\x00\x00\x09{}", b"\x00\x00\x00\x02{}", b'\x00\x00\x00\x0b{"t":"zzz"}'):
            with self.assertRaises(RelayMessageError):
                decode_message(data)


class ControlTests(unittest.TestCase):
    def test_room_url(self):
        self.assertEqual(room_url("https://relay.example", "ab", "host"), "wss://relay.example/v1/rooms/ab?role=host")
        self.assertEqual(room_url("http://127.0.0.1:9", "ab", "phone"), "ws://127.0.0.1:9/v1/rooms/ab?role=phone")

    def test_parse_control_accepts_known_frames(self):
        self.assertEqual(parse_control('{"type":"ready","you":1,"peers":[{"id":2,"role":"phone"}]}')["you"], 1)
        self.assertEqual(parse_control('{"type":"error","code":"paused"}')["code"], "paused")

    def test_parse_control_rejects_malformed(self):
        for text in (
            "not json",
            '{"type":"auth"}',
            '{"type":"ready","you":"1","peers":[]}',
            '{"type":"ready","you":1,"peers":[{"id":2,"role":"admin"}]}',
            '{"type":"joined","peer":{"id":1.5,"role":"host"}}',
            '{"type":"left","peer":"x"}',
            '{"type":"error"}',
            '{"type":"other"}',
            "[]",
        ):
            self.assertIsNone(parse_control(text), text)


@unittest.skipUnless(importlib.util.find_spec("nacl"), "PyNaCl not installed")
class CryptoVectorTests(unittest.TestCase):
    def test_xchacha(self):
        from nacl.bindings import crypto_aead_xchacha20poly1305_ietf_encrypt

        v = VECTORS["xchacha"]
        sealed = crypto_aead_xchacha20poly1305_ietf_encrypt(
            bytes.fromhex(v["plaintext"]), bytes.fromhex(v["aad"]), bytes.fromhex(v["nonce"]), bytes.fromhex(v["key"])
        )
        self.assertEqual(sealed.hex(), v["sealed"])

    @unittest.skipUnless(importlib.util.find_spec("omnichat_bridge.session"), "session.py arrives in the next task")
    def test_session_keys(self):
        from omnichat_bridge.session import derive_session_keys

        v = VECTORS["sessionKeys"]
        session_id, phone_to_host, host_to_phone = derive_session_keys(
            bytes.fromhex(v["shared"]),
            bytes.fromhex(v["phonePublic"]),
            bytes.fromhex(v["hostPublic"]),
            room_keys(bytes.fromhex(v["secret"])),
        )
        self.assertEqual(session_id.hex(), v["sessionId"])
        self.assertEqual(phone_to_host.hex(), v["phoneToHost"])
        self.assertEqual(host_to_phone.hex(), v["hostToPhone"])


if __name__ == "__main__":
    unittest.main()
