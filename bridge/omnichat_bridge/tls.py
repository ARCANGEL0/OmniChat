"""Certificates for encrypted connections, the same on every computer.

Python from python.org on macOS comes without any trusted certificates until someone runs its
"Install Certificates" step, so the Bridge brings Mozilla's list (certifi) instead of relying on that."""

from __future__ import annotations

import ssl

import certifi


def tls_context() -> ssl.SSLContext:
    return ssl.create_default_context(cafile=certifi.where())
