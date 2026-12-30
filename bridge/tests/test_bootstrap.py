from __future__ import annotations

import contextlib
import io
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import server


def result(returncode=0, stdout="", stderr=""):
    return subprocess.CompletedProcess([], returncode, stdout, stderr)


class FakeRun:
    """Stands in for subprocess.run: creates the venv folder and answers pip as told."""

    def __init__(self, venv=None, pip=None):
        self.venv = venv or result()
        self.pip = pip or result()
        self.commands = []

    def __call__(self, command, **kwargs):
        self.commands.append(command)
        if command[1:3] == ["-m", "venv"]:
            if self.venv.returncode == 0:
                python = server.env_python(Path(command[3]))
                python.parent.mkdir(parents=True)
                python.write_text("")
            return self.venv
        return self.pip


class BootstrapTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.env = self.tmp / ".omnichat-env"
        self.requirements = self.tmp / "requirements.txt"
        self.requirements.write_text("pynacl==1.6.2\n")

    def test_too_old_python_is_explained(self):
        problem = server.python_problem((3, 8, 10))
        self.assertIn("3.9", problem)
        self.assertIn("python.org", problem)
        self.assertIsNone(server.python_problem((3, 9, 0)))

    def test_env_python_path_per_system(self):
        self.assertEqual(server.env_python(self.env, "win32"), self.env / "Scripts" / "python.exe")
        self.assertEqual(server.env_python(self.env, "linux"), self.env / "bin" / "python")
        self.assertEqual(server.env_python(self.env, "darwin"), self.env / "bin" / "python")

    def test_install_needed_until_marked_ready(self):
        self.assertTrue(server.needs_install(self.env, self.requirements))
        self.env.mkdir()
        self.assertTrue(server.needs_install(self.env, self.requirements))
        (self.env / ".ready").write_text("something else")
        self.assertTrue(server.needs_install(self.env, self.requirements))
        (self.env / ".ready").write_text(server.requirements_hash(self.requirements))
        server.env_python(self.env).parent.mkdir(parents=True)
        server.env_python(self.env).write_text("")
        self.assertFalse(server.needs_install(self.env, self.requirements))

    def test_install_needed_when_its_python_is_gone(self):
        # For example after Homebrew upgraded the Python the env was made from.
        self.env.mkdir()
        (self.env / ".ready").write_text(server.requirements_hash(self.requirements))
        self.assertTrue(server.needs_install(self.env, self.requirements))

    def test_unremovable_old_env_is_explained(self):
        self.env.mkdir()
        with mock.patch.object(server.shutil, "rmtree", side_effect=PermissionError("in use")):
            with self.assertRaises(server.SetupError) as caught:
                server.install(self.env, self.requirements, run=FakeRun())
        self.assertIn(".omnichat-env", str(caught.exception))
        self.assertIn("Delete it", str(caught.exception))

    def test_second_launch_during_setup_leaves_the_env_alone(self):
        from omnichat_bridge.app import hold_instance_lock
        import socket
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        lock = hold_instance_lock(port)
        self.addCleanup(lock.close)
        install = mock.Mock()
        out = io.StringIO()
        with mock.patch.object(server, "LOCK_PORT", port, create=True), mock.patch.object(server, "install", install), \
                mock.patch.object(server, "needs_install", return_value=True), mock.patch.object(server, "ENV_DIR", self.env), \
                contextlib.redirect_stdout(out):
            self.assertEqual(server.main([]), 1)
        install.assert_not_called()
        self.assertIn("already running", out.getvalue())

    def test_interrupted_install_starts_over(self):
        self.env.mkdir()
        (self.env / "half-made").write_text("left by a run that was stopped")
        server.install(self.env, self.requirements, run=FakeRun())
        self.assertFalse((self.env / "half-made").exists())
        self.assertFalse(server.needs_install(self.env, self.requirements))

    def test_setup_output_survives_an_old_windows_console_encoding(self):
        # Windows with Python 3.9 writes captured or redirected output as cp1252, which has no "✓".
        raw = io.BytesIO()
        out = io.TextIOWrapper(raw, encoding="cp1252")
        with contextlib.redirect_stdout(out):
            server.install(self.env, self.requirements, run=FakeRun())
        out.flush()
        self.assertIn(b"PyNaCl", raw.getvalue())

    def test_failed_pip_leaves_nothing_marked_ready(self):
        with self.assertRaises(server.SetupError):
            server.install(self.env, self.requirements, run=FakeRun(pip=result(1, stderr="ERROR: something broke")))
        self.assertTrue(server.needs_install(self.env, self.requirements))

    def test_installs_only_pinned_wheels(self):
        run = FakeRun()
        server.install(self.env, self.requirements, run=run)
        pip = run.commands[-1]
        self.assertIn("--require-hashes", pip)
        self.assertIn("--only-binary=:all:", pip)

    def test_missing_venv_explains_apt_package(self):
        venv = result(1, stdout="The virtual environment was not created successfully because ensurepip is not available.")
        with self.assertRaises(server.SetupError) as caught:
            server.install(self.env, self.requirements, run=FakeRun(venv=venv))
        self.assertIn("sudo apt install python3-venv", str(caught.exception))

    def test_offline_install_says_so(self):
        pip = result(1, stderr="WARNING: Retrying ... NewConnectionError ...\nERROR: No matching distribution found for pynacl")
        with self.assertRaises(server.SetupError) as caught:
            server.install(self.env, self.requirements, run=FakeRun(pip=pip))
        self.assertIn("internet", str(caught.exception))

    def test_missing_build_names_the_system(self):
        pip = result(1, stderr="ERROR: Could not find a version that satisfies the requirement cffi (from versions: none)\nERROR: No matching distribution found for cffi")
        with self.assertRaises(server.SetupError) as caught:
            server.install(self.env, self.requirements, run=FakeRun(pip=pip))
        self.assertIn("no build for this system", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
