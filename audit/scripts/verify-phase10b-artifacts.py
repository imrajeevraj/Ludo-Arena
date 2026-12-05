"""Validate the exact Phase 10B release-test payloads and write their provenance."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
from zipfile import ZipFile

PHASE = os.environ.get('LUDO_ARTIFACT_PHASE', '10B')
AUDIT_DIRS = {'10B': 'phase-10B-ui-remediation', '10C': 'phase-10C-ui-qualification'}
ROOT = Path(f'dist/phase-{PHASE}')
AUDIT = Path('audit') / AUDIT_DIRS[PHASE]
SDK = Path(os.environ.get('ANDROID_HOME', Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk'))
TOOLS = SDK / 'build-tools/36.1.0'
source_ref = os.environ.get('LUDO_PHASE10B_SOURCE_COMMIT', 'HEAD')
SOURCE = subprocess.check_output(['git', 'rev-parse', '--verify', f'{source_ref}^{{commit}}'], text=True).strip()
subprocess.run(['git', 'diff', '--quiet', SOURCE, '--', 'src', 'public', 'android', 'angular.json',
                'ngsw-config.json', 'package.json', 'package-lock.json'], check=True)
policy = runpy.run_path('audit/scripts/verify-phase09r-artifact-provenance.py')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def save(file, data):
    file.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')


records = []
for edition in ('personal', 'commercial'):
    site = ROOT / 'web' / edition / 'browser'
    pwa = ROOT / 'pwa' / edition / 'browser'
    apk = ROOT / 'android' / f'Ludo-Arena-{edition.title()}-Refined.apk'
    signature = subprocess.check_output([str(TOOLS / 'apksigner.bat'), 'verify', '--verbose', '--print-certs', str(apk)], text=True)
    assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in signature
    (AUDIT / 'evidence' / f'{edition}-apksigner.txt').write_text(signature, encoding='utf-8')
    subprocess.run([str(TOOLS / 'zipalign.exe'), '-c', '-P', '16', '4', str(apk)], check=True)
    metadata = subprocess.check_output([str(TOOLS / 'aapt2.exe'), 'dump', 'badging', str(apk)], encoding='utf-8')
    (AUDIT / 'evidence' / f'{edition}-badging.txt').write_text(metadata, encoding='utf-8')
    app_id = re.search(r"^package: name='([^']+)'", metadata).group(1)
    assert app_id == 'com.smvmsoftware.ludoarena' + ('.commercial' if edition == 'commercial' else '')
    with ZipFile(apk) as archive:
        assert archive.testzip() is None
        service_worker = (site / 'ngsw.json').read_bytes()
        manifest = json.loads(service_worker)
        assert manifest['appData']['edition'] == edition
        files = [f.relative_to(site).as_posix() for f in site.rglob('*') if f.is_file()]
        assert set(files) == {f.relative_to(pwa).as_posix() for f in pwa.rglob('*') if f.is_file()}
        for relative in files:
            data = (site / relative).read_bytes()
            assert data == (pwa / relative).read_bytes() == archive.read('assets/public/' + relative)
        for relative, digest in manifest['hashTable'].items():
            assert hashlib.sha1((site / relative.lstrip('/')).read_bytes()).hexdigest() == digest
        for resource in ('ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground', 'splash_brand_icon'):
            assert any('/' + resource + '.' in file for file in archive.namelist())
    record = dict(edition=edition, applicationId=app_id, path=apk.as_posix(), bytes=apk.stat().st_size,
                  sha256=sha(apk.read_bytes()), web=site.as_posix(), pwa=pwa.as_posix(),
                  precacheSha256=sha(service_worker), precacheEntries=len(manifest['hashTable']),
                  signerSha256=re.search('certificate SHA-256 digest: (\\w+)', signature).group(1),
                  debugSigned=True, alignment16KiB='PASS')
    if edition == 'commercial':
        scripts = list(site.rglob('*.js'))
        assert scripts and not any(marker in file.read_bytes() for file in scripts for marker in policy['UNEQUAL_ALGORITHMS'])
        record['commercialPolicyScripts'] = [len(scripts), policy['verify_packaged_commercial_policy'](apk, 'assets/public/')]
    records.append(record)

manifest = dict(status='PASS', sourceCommit=SOURCE, verifiedAt=datetime.now(timezone.utc).isoformat(), artifacts=records)
save(ROOT / 'android/BUILD_MANIFEST.json', manifest)
save(AUDIT / ('17_BUILD_MANIFEST.json' if PHASE == '10B' else 'evidence/candidate/build-manifest.json'), manifest)
(ROOT / 'android/SHA256SUMS.txt').write_text(''.join(
    f"{r['sha256']}  {Path(r['path']).name}\n" for r in records), encoding='ascii')
print(SOURCE, [(r['edition'], r['bytes']) for r in records])
