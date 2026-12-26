"""Resolve pinned upstream raw inputs from versioned directories under local/."""

from __future__ import annotations

import json
import re
from pathlib import Path

VERSION_RE = re.compile(r'^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$')
VERSION_DIR_RE = re.compile(r'^v((?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*))$')


def _parse_version(version: str) -> tuple[int, int, int]:
    if VERSION_RE.fullmatch(version) is None:
        raise ValueError(f'Invalid semantic version: {version!r}')
    major, minor, patch = (int(part) for part in version.split('.'))
    return major, minor, patch


def product_version(root: Path | str) -> str:
    manifest_path = Path(root) / 'extension' / 'manifest.json'
    try:
        data = json.loads(manifest_path.read_text(encoding='utf-8'))
    except Exception as exc:
        raise ValueError(f'Invalid product version: {exc}') from exc
    version = data.get('version') if isinstance(data, dict) else None
    if (
        not isinstance(version, str)
        or VERSION_RE.fullmatch(version) is None
        or version == '0.0.0'
        or any(int(part) > 65535 for part in version.split('.'))
    ):
        raise ValueError(f'Invalid product version: {version!r}')
    return version


def resolve_raw_input(root: Path, name: str, version: str | None = None) -> Path:
    """Return the newest local/vX.Y.Z/<name> whose version is <= target version."""
    target = _parse_version(product_version(root) if version is None else version)
    local_dir = root / 'local'
    if not local_dir.is_dir():
        raise ValueError(f'Missing local/ directory for raw input: {name}')
    candidates: list[tuple[tuple[int, int, int], Path]] = []
    for entry in local_dir.iterdir():
        if not entry.is_dir():
            continue
        m = VERSION_DIR_RE.fullmatch(entry.name)
        if m is None:
            continue
        ver = _parse_version(m.group(1))
        if ver <= target:
            candidates.append((ver, entry))
    candidates.sort(key=lambda item: item[0], reverse=True)
    for _, ver_dir in candidates:
        candidate = ver_dir / name
        if candidate.is_file():
            return candidate
    target_str = '.'.join(map(str, target))
    raise ValueError(f'Missing raw input {name} in local/v* (<= v{target_str})')
