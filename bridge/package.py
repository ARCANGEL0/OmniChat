"""Builds the download: release/OmniChat-Bridge-<version>.zip and release/SHA256SUMS.txt.
Usage: python package.py

The same sources always give the same zip, byte for byte, so anyone can rebuild it and compare."""

from __future__ import annotations

import hashlib
import os
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from omnichat_bridge import VERSION  # noqa: E402

# A fixed date keeps the zip reproducible.
STAMP = (2026, 1, 1, 0, 0, 0)


class PackageError(Exception):
    pass


def contents() -> list[tuple[str, Path, int]]:
    """(name in the zip, source file, unix mode)"""
    files = [("server.py", HERE / "server.py", 0o644), ("requirements.txt", HERE / "requirements.txt", 0o644),
             ("GUIDE.md", HERE / "GUIDE.md", 0o644), ("LICENSE", ROOT / "LICENSE", 0o644),
             ("Start OmniChat Bridge.bat", HERE / "launchers" / "Start OmniChat Bridge.bat", 0o644),
             ("Start OmniChat Bridge.command", HERE / "launchers" / "Start OmniChat Bridge.command", 0o755)]
    files += [(f"omnichat_bridge/{module.name}", module, 0o644) for module in sorted((HERE / "omnichat_bridge").glob("*.py"))]
    return files


def build(out: Path, ref_name: str | None = None) -> Path:
    if ref_name and ref_name != f"bridge-v{VERSION}":
        raise PackageError(f"The tag {ref_name} doesn't match the Bridge version {VERSION}.")
    out.mkdir(parents=True, exist_ok=True)
    zip_path = out / f"OmniChat-Bridge-{VERSION}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, source, mode in contents():
            data = source.read_bytes()
            if name.endswith(".bat"):
                # cmd.exe misreads some lines of a batch file with Unix line endings.
                data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            elif name.endswith(".command"):
                # And the shell can't run a script with Windows ones, as a Windows checkout would give it.
                data = data.replace(b"\r\n", b"\n")
            info = zipfile.ZipInfo(f"OmniChat-Bridge-{VERSION}/{name}", STAMP)
            info.external_attr = (0o100000 | mode) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, data)
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    (out / "SHA256SUMS.txt").write_text(f"{digest}  {zip_path.name}\n")
    return zip_path


if __name__ == "__main__":
    try:
        print(build(HERE / "release", os.environ.get("GITHUB_REF_NAME")))
    except PackageError as error:
        sys.exit(str(error))
