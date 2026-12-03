"""Verify a build's unsigned release APK and AAB and its separately signed QA APK."""

import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree
from zipfile import ZipFile


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def run(*args, check=True):
    return subprocess.run(args, check=check, text=True, encoding='utf-8',
                          errors='replace', stdout=subprocess.PIPE, stderr=subprocess.STDOUT)


root = Path(sys.argv[1])
manifest = json.loads((root / 'build-provenance.json').read_text(encoding='utf-8'))
edition = manifest['edition']
require(edition in ('personal', 'commercial'), 'Unknown edition')
app_id = 'com.smvmsoftware.ludoarena' + ('.commercial' if edition == 'commercial' else '')
sdk = os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT')
if not sdk and os.name == 'nt':
    sdk = Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk'
require(sdk, 'Set ANDROID_HOME or ANDROID_SDK_ROOT')
tools = Path(sdk) / 'build-tools/36.1.0'
windows = os.name == 'nt'
aapt = tools / ('aapt2.exe' if windows else 'aapt2')
apksigner = tools / 'apksigner'
zipalign = tools / ('zipalign.exe' if windows else 'zipalign')


def verify_apk(file):
    if windows:
        java_bin = Path(os.environ['JAVA_HOME']) / 'bin/java.exe' if os.environ.get('JAVA_HOME') else 'java'
        return run(java_bin, '-jar', tools / 'lib/apksigner.jar', 'verify', '--print-certs', file, check=False)
    return run(apksigner, 'verify', '--print-certs', file, check=False)


def apk_components(raw):
    entries = []
    for component in re.finditer(r'^ +E: (activity|activity-alias|receiver|provider|service)\b[^\n]*\n'
                                 r'((?: +A:[^\n]*\n)*)', raw, re.MULTILINE):
        kind, attributes = component.groups()
        name = re.search(r'android:name\([^)]*\)="([^"]+)"', attributes)
        access = re.search(r'android:exported\([^)]*\)=(true|false)\b', attributes)
        permission = re.search(r'android:permission\([^)]*\)="([^"]+)"', attributes)
        if name:
            entries.append({'type': kind, 'name': name.group(1),
                            'exported': bool(access and access.group(1) == 'true'),
                            'permission': permission.group(1) if permission else None})
    return entries


inventory = []
rows = manifest['artifacts']
require(sorted(row['buildType'] for row in rows) == ['debug', 'release-aab', 'release-apk'],
        'Expected exactly one APK of each type and one bundle')
expected_sums = []
for row in rows:
    name = row['artifactName']
    require(Path(name).name == name, 'Invalid artifact name')
    file = root / name
    digest = hashlib.sha256(file.read_bytes()).hexdigest()
    require(digest == row['sha256'] and file.stat().st_size == row['sizeBytes'], f'Artifact changed: {name}')
    expected_sums.append(f'{digest}  {name}')
    is_bundle = row['buildType'] == 'release-aab'
    is_debug = row['buildType'] == 'debug'
    details = {'name': name, 'buildType': row['buildType'], 'sha256': digest, 'applicationId': app_id}
    with ZipFile(file) as package:
        require(package.testzip() is None, f'Invalid ZIP CRC: {name}')
        names = package.namelist()
        prefix = 'base/' if is_bundle else ''
        require(len(set(names)) == len(names), f'Duplicate archive entries: {name}')
        require(not any(re.match(r'META-INF/[^/]+\.(SF|RSA|DSA|EC)$', entry, re.I) for entry in names)
                if is_bundle else True, 'Unsigned AAB unexpectedly has a JAR signature')
        if is_bundle:
            require({'BundleConfig.pb', 'base/manifest/AndroidManifest.xml'} <= set(names),
                    'The bundle is missing Android App Bundle entries')
        plugins = json.loads(package.read(prefix + 'assets/capacitor.plugins.json'))
        details['plugins'] = sorted(plugin['pkg'] for plugin in plugins)
        require('@capacitor/preferences' not in details['plugins'], 'Unrestricted Preferences plugin shipped')
        require(prefix + 'assets/public/index.html' in names, 'Missing packaged application')
        details['nativeLibraries'] = [entry for entry in names if re.search(r'(?:^|/)lib/[^/]+/[^/]+\.so$', entry)]
    if not is_bundle:
        signature = verify_apk(file)
        require((signature.returncode == 0) == is_debug, f'Unexpected signature state: {name}')
        if is_debug:
            cert = re.search(r'certificate SHA-256 digest: ([0-9a-f]+)', signature.stdout)
            require(cert is not None, 'Missing QA signer fingerprint')
            details['certificateSha256'] = cert.group(1)
        else:
            require('DOES NOT VERIFY' in signature.stdout and 'Missing META-INF/MANIFEST.MF' in signature.stdout,
                    'Expected APK signature absence')
        badging = run(aapt, 'dump', 'badging', file).stdout
        expected = f"package: name='{app_id}' versionCode='1' versionName='{manifest['version']}'"
        require(expected in badging and "minSdkVersion:'26'" in badging and "targetSdkVersion:'36'" in badging,
                f'Unexpected APK metadata: {name}')
        permissions = sorted(set(re.findall(r"^uses-permission(?:-sdk-23)?: name='([^']+)'", badging, re.MULTILINE)))
        require(set(permissions) <= {'android.permission.VIBRATE', app_id + '.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'},
                f'APK requests unexpected permissions: {name}')
        details['permissions'] = permissions
        details['debuggable'] = 'application-debuggable' in badging
        require(details['debuggable'] == is_debug, f'Unexpected Android manifest debug flag: {name}')
        raw_manifest = run(aapt, 'dump', 'xmltree', file, '--file', 'AndroidManifest.xml').stdout
        require(re.search(r'android:usesCleartextTraffic\([^)]*\)=false\b', raw_manifest),
                f'Cleartext traffic is not explicitly disabled: {name}')
        details['cleartextTraffic'] = False
        details['components'] = apk_components(raw_manifest)
        exported = [component for component in details['components'] if component['exported']]
        require(any(component['name'] == 'com.smvmsoftware.ludoarena.MainActivity' for component in exported) and
                all(component['name'] == 'com.smvmsoftware.ludoarena.MainActivity' or
                    component['permission'] == 'android.permission.DUMP' for component in exported),
                f'Unexpected exported Android component: {name}')
        run(zipalign, '-c', '-P', '16', '4', file)
    jar = os.environ.get('LUDO_BUNDLETOOL_JAR')
    if is_bundle and jar:
        run('java', '-jar', jar, 'validate', f'--bundle={file}')
        xml = ElementTree.fromstring(run('java', '-jar', jar, 'dump', 'manifest', f'--bundle={file}').stdout)
        attr = '{http://schemas.android.com/apk/res/android}'
        sdk_info = xml.find('uses-sdk')
        require(xml.get('package') == app_id and xml.get(attr + 'versionCode') == '1' and
                xml.get(attr + 'versionName') == manifest['version'] and sdk_info is not None and
                sdk_info.get(attr + 'minSdkVersion') == '26' and sdk_info.get(attr + 'targetSdkVersion') == '36',
                f'Unexpected Android App Bundle metadata: {name}')
        details['bundletoolValidation'] = 'PASS'
    inventory.append(details)

require((root / 'SHA256SUMS.txt').read_text().splitlines() == expected_sums, 'Checksum inventory does not match')
(root / 'package-verification.json').write_text(json.dumps(inventory, indent=2) + '\n', encoding='utf-8')
