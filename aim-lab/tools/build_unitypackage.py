#!/usr/bin/env python3
"""Build a ready-to-import RK-AimLab.unitypackage from the exact C# source and JS templates."""
import gzip
import io
import re
import tarfile
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'assets'
JS = (ROOT / 'unity-export.js').read_text(encoding='utf-8')


def js_template(name):
    m = re.search(rf'export const {name} = `(.*?)`;', JS, re.S)
    if not m:
        raise RuntimeError(f'Could not find template {name}')
    return m.group(1)


def js_const(name):
    m = re.search(rf'const {name} = `(.*?)`;', JS, re.S)
    if not m:
        raise RuntimeError(f'Could not find const {name}')
    return m.group(1)


def guid():
    return uuid.uuid4().hex


def mono_meta(g):
    return f"""fileFormatVersion: 2
guid: {g}
MonoImporter:
  externalObjects: {{}}
  serializedVersion: 2
  defaultReferences: []
  executionOrder: 0
  icon: {{instanceID: 0}}
  userData:
  assetBundleName:
  assetBundleVariant:
"""


def default_meta(g, folder=False):
    return f"""fileFormatVersion: 2
guid: {g}
folderAsset: {'yes' if folder else 'no'}
DefaultImporter:
  externalObjects: {{}}
  userData:
  assetBundleName:
  assetBundleVariant:
"""


def add_bytes(tf, pathname, data, meta):
    g = guid()
    for suffix, content in [('pathname', (pathname + '\n').encode()), ('asset', data), ('asset.meta', meta.encode())]:
        info = tarfile.TarInfo(f'{g}/{suffix}')
        info.size = len(content)
        info.mode = 0o644
        tf.addfile(info, io.BytesIO(content))


def main():
    out = ASSETS / 'RK-AimLab.unitypackage'
    controller = (ASSETS / 'AutoAimController.cs').read_text(encoding='utf-8')
    demo_setup = js_template('DEMO_SETUP_CS')
    demo_weapon = js_template('DEMO_WEAPON_CS')
    readme = js_const('PACKAGE_README')
    with tarfile.open(out, 'w:gz') as tf:
        fg = guid()
        info = tarfile.TarInfo(f'{fg}/pathname')
        data = b'Assets/RK Aim Lab\n'
        info.size = len(data)
        tf.addfile(info, io.BytesIO(data))
        info = tarfile.TarInfo(f'{fg}/asset.meta')
        data = default_meta(fg, True).encode()
        info.size = len(data)
        tf.addfile(info, io.BytesIO(data))

        add_bytes(tf, 'Assets/RK Aim Lab/AutoAimController.cs', controller.encode(), mono_meta(guid()))
        add_bytes(tf, 'Assets/RK Aim Lab/AutoAimDemoSetup.cs', demo_setup.encode(), mono_meta(guid()))
        add_bytes(tf, 'Assets/RK Aim Lab/DemoWeapon.cs', demo_weapon.encode(), mono_meta(guid()))
        add_bytes(tf, 'Assets/RK Aim Lab/README.md', readme.encode(), default_meta(guid()))
    print('built', out, out.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
