import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile


def run(*args):
    return subprocess.check_output(args, text=True, encoding='utf-8', errors='replace')


root = Path('audit/phase-08/evidence')
tools = Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk/build-tools/36.1.0'
artifacts = json.loads((root / 'android/artifacts/artifacts.json').read_text(encoding='utf-8-sig'))
inventories = []
permissions = []
for row in artifacts:
    file = Path(row['path'])
    assert hashlib.sha256(file.read_bytes()).hexdigest() == row['sha256']
    with ZipFile(file) as apk:
        names = apk.namelist()
        libs = [name for name in names if re.search(r'(?:^|/)lib/[^/]+/[^/]+\.so$', name)]
        plugin_path = 'base/assets/capacitor.plugins.json' if file.suffix == '.aab' else 'assets/capacitor.plugins.json'
        plugins = json.loads(apk.read(plugin_path))
        assert not any(plugin['pkg'] == '@capacitor/preferences' for plugin in plugins)
    append = dict(row, nativeLibraries=libs, capacitorPlugins=[plugin['pkg'] for plugin in plugins])
    if file.suffix == '.apk':
        raw = run(str(tools / 'aapt2.exe'), 'dump', 'xmltree', str(file), '--file', 'AndroidManifest.xml')
        badging = run(str(tools / 'aapt2.exe'), 'dump', 'badging', str(file))
        requested = sorted(set(re.findall(r"^uses-permission(?:-sdk-23)?: name='([^']+)'", badging, re.MULTILINE)))
        allowed = {'android.permission.VIBRATE', row['applicationId'] + '.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'}
        assert set(requested) <= allowed
        debug = bool(re.search(r'android:debuggable\([^)]*\)=true\b', raw))
        assert debug == (row['signing'] == 'DEBUG_SIGNED')
        components = []
        for chunk in re.split(r'(?=^ +E: (?:activity|activity-alias|receiver|provider|service)\b)', raw, flags=re.MULTILINE)[1:]:
            match = re.match(r' +E: ([\w-]+)', chunk)
            details = chunk.split('E: ', 2)[1]
            name = re.search(r'android:name.*?="([^"]+)"', details)
            if match and name:
                is_exported = bool(re.search(r'android:exported\([^)]*\)=true\b', details))
                permission = re.search(r'android:permission\([^)]*\)="([^"]+)"', details)
                components.append(dict(type=match.group(1), name=name.group(1), exported=is_exported,
                                       permission=permission.group(1) if permission else None))
        assert any(component['type'] == 'activity' and component['exported'] for component in components)
        assert all(not component['exported'] or component['type'] == 'activity' or
                   component['permission'] == 'android.permission.DUMP' for component in components)
        permissions.append(dict(edition=row['edition'], signing=row['signing'], requested=requested, components=components))
        if libs:
            run(str(tools / 'zipalign.exe'), '-c', '-P', '16', '4', str(file))
        append.update(debuggable=debug, pageAlignment='PASS' if libs else 'NOT_APPLICABLE_NO_NATIVE_LIBRARIES')
    inventories.append(append)

assert len(inventories) == 6
(root / 'android/package-inventory.json').write_text(json.dumps(dict(
    artifacts=inventories, permissions=permissions), indent=2) + '\n', encoding='utf-8')
