from __future__ import annotations

import subprocess
import tempfile
import unittest
from pathlib import Path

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
                Path(command[3]).mkdir(parents=True)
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
        self.assertFalse(server.needs_install(self.env, self.requirements))

    def test_interrupted_install_starts_over(self):
        self.env.mkdir()
        (self.env / "half-made").write_text("left by a run that was stopped")
        server.install(self.env, self.requirements, run=FakeRun())
        self.assertFalse((self.env / "half-made").exists())
        self.assertFalse(server.needs_install(self.env, self.requirements))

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
