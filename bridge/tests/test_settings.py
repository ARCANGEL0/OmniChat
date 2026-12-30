from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

from omnichat_bridge.settings import (
    DEFAULT_BEEPER_URL,
    Settings,
    SettingsError,
    beeper_token,
    beeper_url,
    load_settings,
    save_settings,
    settings_dir,
)


class SettingsTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp()) / "omnichat-bridge"

    def test_paths_per_system(self):
        home = Path("/home/someone")
        self.assertEqual(settings_dir("linux", {}, home), home / ".config" / "omnichat-bridge")
        self.assertEqual(settings_dir("linux", {"XDG_CONFIG_HOME": "/xdg"}, home), Path("/xdg/omnichat-bridge"))
        self.assertEqual(settings_dir("darwin", {}, home), home / "Library" / "Application Support" / "OmniChat Bridge")
        self.assertEqual(settings_dir("win32", {"APPDATA": "C:/Users/someone/AppData/Roaming"}, home), Path("C:/Users/someone/AppData/Roaming/OmniChat Bridge"))

    def test_fresh_settings_are_unpaired(self):
        settings = load_settings(self.dir)
        self.assertIsNone(settings.secret)
        self.assertEqual(settings.beeper_url, DEFAULT_BEEPER_URL)

    def test_round_trip_in_a_private_file(self):
        save_settings(Settings(secret="ABCD", beeper_token="t", beeper_client_id="c"), self.dir)
        self.assertEqual(load_settings(self.dir), Settings(secret="ABCD", beeper_token="t", beeper_client_id="c"))
        saved = json.loads((self.dir / "config.json").read_text())
        self.assertEqual(saved, {"secret": "ABCD", "beeperUrl": DEFAULT_BEEPER_URL, "beeperToken": "t", "beeperClientId": "c"})
        if sys.platform != "win32":
            self.assertEqual((self.dir / "config.json").stat().st_mode & 0o777, 0o600)

    def test_env_values_override_without_being_saved(self):
        settings = Settings(beeper_token="saved")
        env = {"BEEPER_ACCESS_TOKEN": "from-env", "BEEPER_DESKTOP_BASE_URL": "http://127.0.0.1:9999/"}
        self.assertEqual(beeper_token(settings, env), "from-env")
        self.assertEqual(beeper_url(settings, env), "http://127.0.0.1:9999")
        self.assertEqual(beeper_token(settings, {}), "saved")
        save_settings(settings, self.dir)
        self.assertEqual(load_settings(self.dir).beeper_token, "saved")

    def test_unreadable_file_is_named(self):
        self.dir.mkdir(parents=True)
        (self.dir / "config.json").write_text("{oops")
        with self.assertRaises(SettingsError) as caught:
            load_settings(self.dir)
        self.assertIn("config.json", str(caught.exception))

    def test_reads_files_from_the_first_bridge(self):
        self.dir.mkdir(parents=True)
        (self.dir / "config.json").write_text(json.dumps({"secret": "XYZ", "beeperUrl": "http://localhost:23373", "pageKey": "ab", "startAtLogin": True}))
        self.assertEqual(load_settings(self.dir).secret, "XYZ")


if __name__ == "__main__":
    unittest.main()
