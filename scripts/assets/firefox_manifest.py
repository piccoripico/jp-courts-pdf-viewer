"""Derive the Firefox Manifest V3 manifest.json from the Chromium source manifest."""

from __future__ import annotations

import copy
import json

FIREFOX_GECKO_SETTINGS = {
    'id': 'jp-courts-pdf-viewer@piccoripico.github.io',
    'strict_min_version': '140.0',
    'data_collection_permissions': {
        'required': ['none'],
    },
}


def to_firefox_manifest(source: dict) -> dict:
    """Convert a Chromium MV3 manifest dict to a Firefox MV3 manifest dict."""
    if not isinstance(source, dict) or source.get('manifest_version') != 3:
        raise ValueError('Source manifest must be a Manifest V3 object')
    bg = source.get('background')
    if not isinstance(bg, dict) or not isinstance(bg.get('service_worker'), str) or not bg['service_worker']:
        raise ValueError('Source manifest must define background.service_worker')

    out = copy.deepcopy(source)
    out.pop('minimum_chrome_version', None)

    ff_bg: dict = {'scripts': [bg['service_worker']]}
    if 'type' in bg:
        ff_bg['type'] = bg['type']
    out['background'] = ff_bg
    out['browser_specific_settings'] = {'gecko': copy.deepcopy(FIREFOX_GECKO_SETTINGS)}
    return out


def to_firefox_manifest_bytes(source_bytes: bytes) -> bytes:
    """Convert raw UTF-8 Chromium manifest.json bytes to deterministic Firefox manifest.json bytes."""
    source = json.loads(source_bytes.decode('utf-8'))
    ff = to_firefox_manifest(source)
    return (json.dumps(ff, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
