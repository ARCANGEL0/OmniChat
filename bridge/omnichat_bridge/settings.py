"""Where the Bridge keeps its pairing secret and Beeper login, readable only by your user."""

from __future__ import annotations

import json
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping

DEFAULT_BEEPER_URL = "http://localhost:23373"
FILE_NAME = "config.json"


class SettingsError(Exception):
    pass


@dataclass
class Settings:
    #: The pairing secret, base32. Whoever has it can read this computer's chats through OmniChat.
    secret: str | None = None
    beeper_url: str = DEFAULT_BEEPER_URL
    beeper_token: str | None = None
    #: The OAuth client Beeper registered for the Bridge's sign-in.
    beeper_client_id: str | None = None


def settings_dir(platform: str = sys.platform, env: Mapping[str, str] = os.environ, home: Path | None = None) -> Path:
    """The same folders the first Bridge used, so an existing pairing carries over."""
    home = home or Path.home()
    if platform == "darwin":
        return home / "Library" / "Application Support" / "OmniChat Bridge"
    if platform == "win32":
        return Path(env.get("APPDATA") or home / "AppData" / "Roaming") / "OmniChat Bridge"
    return Path(env.get("XDG_CONFIG_HOME") or home / ".config") / "omnichat-bridge"


def load_settings(directory: Path | None = None) -> Settings:
    file = (directory or settings_dir()) / FILE_NAME
    if not file.exists():
        return Settings()
    try:
        saved = json.loads(file.read_text(encoding="utf-8"))
        if not isinstance(saved, dict):
            raise ValueError
    except (ValueError, UnicodeDecodeError):
        raise SettingsError(f"{file} can't be read. Move it somewhere else and run the Bridge again to start fresh.") from None
    return Settings(
        secret=saved.get("secret"),
        beeper_url=saved.get("beeperUrl") or DEFAULT_BEEPER_URL,
        beeper_token=saved.get("beeperToken"),
        beeper_client_id=saved.get("beeperClientId"),
    )


def save_settings(settings: Settings, directory: Path | None = None) -> None:
    directory = directory or settings_dir()
    directory.mkdir(parents=True, exist_ok=True)
    data = {
        "secret": settings.secret,
        "beeperUrl": settings.beeper_url,
        "beeperToken": settings.beeper_token,
        "beeperClientId": settings.beeper_client_id,
    }
    temporary = directory / (FILE_NAME + ".new")
    # Created private from the start, then swapped in whole, so a crash never leaves half a file.
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as out:
        json.dump({key: value for key, value in data.items() if value is not None}, out, indent=2)
    os.chmod(temporary, 0o600)
    os.replace(temporary, directory / FILE_NAME)


def beeper_url(settings: Settings, env: Mapping[str, str] = os.environ) -> str:
    """BEEPER_DESKTOP_BASE_URL wins, the same variable Beeper's own CLI reads."""
    return (env.get("BEEPER_DESKTOP_BASE_URL") or settings.beeper_url).rstrip("/")


def beeper_token(settings: Settings, env: Mapping[str, str] = os.environ) -> str | None:
    """BEEPER_ACCESS_TOKEN wins, the same variable Beeper's own CLI reads. It is never saved."""
    token = env.get("BEEPER_ACCESS_TOKEN") or settings.beeper_token
    return token.strip() if token else None
