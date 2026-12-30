#!/usr/bin/env python3
"""OmniChat Bridge. Start it with:  python server.py

It connects Beeper on this computer to OmniChat on your phone and Even G2. The first run puts the few
libraries it needs into a folder called .omnichat-env next to this file; nothing is installed
anywhere else, and deleting that folder undoes it. GUIDE.md explains the rest.

This file only uses Python's standard library, and on purpose no newer syntax than very old
Pythons understand, so someone with an old Python gets a clear sentence instead of a crash.
"""

import hashlib
import shutil
import socket
import subprocess
import sys
from pathlib import Path

MIN_PYTHON = (3, 9)
HERE = Path(__file__).resolve().parent
ENV_DIR = HERE / ".omnichat-env"
REQUIREMENTS = HERE / "requirements.txt"
LIBRARIES = ("PyNaCl", "websockets", "rich", "questionary", "segno", "certifi")
PYTHON_DOWNLOAD = "https://www.python.org/downloads/"
# The port omnichat_bridge.app holds while the Bridge runs; held here too while setting up.
LOCK_PORT = 23380
OFFLINE_SIGNS = ("NewConnectionError", "Temporary failure in name resolution", "Failed to establish a new connection",
                 "Name or service not known", "nodename nor servname", "getaddrinfo failed", "ConnectTimeoutError")


class SetupError(Exception):
    pass


def python_problem(version_info):
    """A sentence explaining why this Python is too old, or None."""
    if tuple(version_info[:2]) >= MIN_PYTHON:
        return None
    found = ".".join(str(part) for part in version_info[:3])
    return "OmniChat Bridge needs Python 3.9 or newer, and this is Python {}. Get a newer one from {}".format(found, PYTHON_DOWNLOAD)


def env_python(env_dir, platform=sys.platform):
    return env_dir / "Scripts" / "python.exe" if platform == "win32" else env_dir / "bin" / "python"


def requirements_hash(requirements):
    return hashlib.sha256(requirements.read_bytes()).hexdigest()


def needs_install(env_dir, requirements):
    """True until an install finished for exactly these requirements, and again if its Python went away."""
    try:
        finished = (env_dir / ".ready").read_text().strip() == requirements_hash(requirements)
    except OSError:
        return True
    return not finished or not env_python(env_dir).exists()


def install(env_dir, requirements, run=subprocess.run):
    # A folder left by a first run that was stopped halfway may be broken; build it again.
    if env_dir.exists():
        try:
            shutil.rmtree(env_dir)
        except OSError:
            raise SetupError("Couldn't clear the old .omnichat-env folder next to server.py. Delete it yourself and start again.") from None
    show("Getting OmniChat Bridge ready (first run only)...")

    made = run([sys.executable, "-m", "venv", str(env_dir)], capture_output=True, text=True)
    if made.returncode != 0:
        shutil.rmtree(env_dir, ignore_errors=True)
        if "ensurepip" in made.stdout + made.stderr:
            raise SetupError("Python's venv module is missing. On Debian or Ubuntu, run: sudo apt install python3-venv")
        raise SetupError("Couldn't create the .omnichat-env folder: " + last_line(made.stdout + made.stderr))

    pip = run([str(env_python(env_dir)), "-m", "pip", "install", "--require-hashes", "--only-binary=:all:",
               "--disable-pip-version-check", "--no-input", "-q", "-r", str(requirements)], capture_output=True, text=True)
    if pip.returncode != 0:
        output = pip.stdout + pip.stderr
        if any(sign in output for sign in OFFLINE_SIGNS):
            raise SetupError("Couldn't download the libraries. Check the internet connection and run it again.")
        if "No matching distribution" in output:
            raise SetupError("One of the libraries has no build for this system (Python {}.{} on {}). The newest Python from {} usually fixes that.".format(
                sys.version_info[0], sys.version_info[1], sys.platform, PYTHON_DOWNLOAD))
        raise SetupError("Installing the libraries failed:\n" + "\n".join(output.strip().splitlines()[-5:]))

    (env_dir / ".ready").write_text(requirements_hash(requirements))
    for name in LIBRARIES:
        show("  ✓ " + name)
    show("This only happens once.")


def hold_lock(port):
    lock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        lock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        lock.bind(("127.0.0.1", port))
    except OSError:
        lock.close()
        return None
    return lock


def show(text):
    """Prints a line even where the console's encoding has no "✓" (old Windows codepages)."""
    try:
        print(text, flush=True)
    except UnicodeEncodeError:
        print(text.replace("✓", "+").encode("ascii", "replace").decode("ascii"), flush=True)


def last_line(text):
    lines = text.strip().splitlines()
    return lines[-1] if lines else "no details"


def main(argv):
    # Never fail over a character the terminal can't show.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")
    problem = python_problem(sys.version_info)
    if problem:
        print(problem)
        return 1

    if Path(sys.prefix).resolve() == ENV_DIR.resolve():
        if "--install-only" in argv:
            return 0
        from omnichat_bridge.app import main as run_bridge
        return run_bridge(argv)

    # A second launch while the first is still setting up must not tear down the folder it is building.
    lock = hold_lock(LOCK_PORT)
    if lock is None:
        print("OmniChat Bridge is already running.")
        return 1
    try:
        if needs_install(ENV_DIR, REQUIREMENTS):
            install(ENV_DIR, REQUIREMENTS)
    except SetupError as error:
        print(error)
        return 1
    except KeyboardInterrupt:
        print("\nStopped. Run it again to finish setting up.")
        return 130
    finally:
        # The Bridge itself takes the lock over as it starts.
        lock.close()
    if "--install-only" in argv:
        return 0

    bridge = subprocess.Popen([str(env_python(ENV_DIR)), str(HERE / "server.py")] + list(argv))
    while True:
        try:
            return bridge.wait()
        except KeyboardInterrupt:
            # The Bridge got the same Ctrl+C and shuts down by itself; wait for it.
            continue


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
