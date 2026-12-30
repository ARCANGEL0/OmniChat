from __future__ import annotations

import os
import ssl
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from omnichat_bridge.link import socket_options
from omnichat_bridge.tls import tls_context


class TlsTests(unittest.TestCase):
    def test_trusts_public_certificates_even_when_python_has_none(self):
        # python.org's macOS Python ships without any certificates until "Install Certificates" is run.
        empty = Path(tempfile.mkdtemp())
        (empty / "none.pem").write_text("")
        with mock.patch.dict(os.environ, {"SSL_CERT_FILE": str(empty / "none.pem"), "SSL_CERT_DIR": str(empty)}):
            if sys.platform != "win32":  # Windows always adds its own certificate store.
                self.assertEqual(ssl.create_default_context().get_ca_certs(), [])
            self.assertGreater(len(tls_context().get_ca_certs()), 50)

    def test_relay_connections_use_those_certificates(self):
        self.assertIsInstance(socket_options("wss://relay.example/v1/rooms/a?role=host")["ssl"], ssl.SSLContext)
        self.assertNotIn("ssl", socket_options("ws://127.0.0.1:9/v1/rooms/a?role=host"))


if __name__ == "__main__":
    unittest.main()
