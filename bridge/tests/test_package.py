from __future__ import annotations

import hashlib
import tempfile
import unittest
import zipfile
from pathlib import Path

import package
from omnichat_bridge import VERSION

FOLDER = f"OmniChat-Bridge-{VERSION}/"
MODULES = ["__init__", "app", "beeper", "link", "protocol", "requests", "session", "settings", "signin", "tls", "ui"]


class PackageTests(unittest.TestCase):
    def setUp(self):
        self.out = Path(tempfile.mkdtemp())
        self.zip_path = package.build(self.out)
        self.zip = zipfile.ZipFile(self.zip_path)
        self.addCleanup(self.zip.close)

    def test_holds_exactly_what_people_need(self):
        expected = {FOLDER + name for name in (
            "server.py", "requirements.txt", "GUIDE.md", "LICENSE",
            "Start OmniChat Bridge.bat", "Start OmniChat Bridge.command",
        )} | {f"{FOLDER}omnichat_bridge/{module}.py" for module in MODULES}
        self.assertEqual(self.zip_path.name, f"OmniChat-Bridge-{VERSION}.zip")
        self.assertEqual(set(self.zip.namelist()), expected)

    def test_mac_launcher_is_executable(self):
        info = self.zip.getinfo(FOLDER + "Start OmniChat Bridge.command")
        self.assertEqual(info.external_attr >> 16, 0o100755)
        self.assertEqual(self.zip.getinfo(FOLDER + "server.py").external_attr >> 16, 0o100644)

    def test_windows_launcher_has_windows_line_endings(self):
        text = self.zip.read(FOLDER + "Start OmniChat Bridge.bat")
        self.assertIn(b"\r\n", text)
        self.assertNotIn(b"\n", text.replace(b"\r\n", b""))
        self.assertNotIn(b"\r\n", self.zip.read(FOLDER + "Start OmniChat Bridge.command"))

    def test_launchers_notice_when_the_zip_wasnt_extracted(self):
        # Double-clicking inside the zip runs the launcher alone, without server.py next to it.
        bat = self.zip.read(FOLDER + "Start OmniChat Bridge.bat").decode()
        command = self.zip.read(FOLDER + "Start OmniChat Bridge.command").decode()
        self.assertIn('if not exist "%~dp0server.py"', bat)
        self.assertIn("Extract the whole zip", bat)
        self.assertIn('[ -f server.py ]', command)
        self.assertIn("Extract the whole zip", command)

    def test_checksums_match_the_zip(self):
        digest = hashlib.sha256(self.zip_path.read_bytes()).hexdigest()
        self.assertEqual((self.out / "SHA256SUMS.txt").read_text(), f"{digest}  {self.zip_path.name}\n")

    def test_same_sources_give_the_same_zip(self):
        again = package.build(Path(tempfile.mkdtemp()))
        self.assertEqual(again.read_bytes(), self.zip_path.read_bytes())

    def test_tag_must_match_the_version(self):
        with self.assertRaises(package.PackageError):
            package.build(Path(tempfile.mkdtemp()), "bridge-v9.9.9")
        package.build(Path(tempfile.mkdtemp()), f"bridge-v{VERSION}")


if __name__ == "__main__":
    unittest.main()
