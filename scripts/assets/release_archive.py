"""Deterministic store-ready extension ZIP (manifest.json at root) and SHA-256 inventory."""

from __future__ import annotations

import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def digest(path: Path) -> str:
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def inventory(root: Path) -> dict[str, dict[str, int | str]]:
    return {
        p.relative_to(root).as_posix(): {'bytes': p.stat().st_size, 'sha256': digest(p)}
        for p in sorted(root.rglob('*'), key=lambda p: p.relative_to(root).as_posix())
        if p.is_file()
    }


def write_archive(extension: Path, output: Path) -> None:
    """Write a deterministic root-level extension ZIP archive and verify every entry."""
    files = inventory(extension)
    with ZipFile(output, 'w', compression=ZIP_DEFLATED, compresslevel=6) as z:
        for n in files:
            info = ZipInfo(n, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            info.compress_type = ZIP_DEFLATED
            z.writestr(info, (extension / n).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=6)
    with ZipFile(output) as z:
        if z.testzip() is not None or z.namelist() != list(files):
            raise ValueError('Invalid archive inventory')
        for n, e in files.items():
            b = z.read(n)
            if len(b) != e['bytes'] or hashlib.sha256(b).hexdigest() != e['sha256']:
                raise ValueError('Archive mismatch: ' + n)
