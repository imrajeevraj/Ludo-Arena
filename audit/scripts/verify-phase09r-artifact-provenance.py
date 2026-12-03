"""Check original candidate bytes independently and compare fresh package payloads."""

import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile


ROOT = Path('audit/phase-09-r')
PRIOR = Path('audit/phase-09/evidence/artifacts')
EVIDENCE = ROOT / 'evidence/artifacts'


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def write(path, payload):
    path.write_text(json.dumps(payload, indent=2) + '\n', encoding='utf-8')


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def archive_payload(path):
    with ZipFile(path) as archive:
        payload = {}
        for name in archive.namelist():
            if name.endswith('/') or name.startswith(('META-INF/', 'BUNDLE-METADATA/')):
                continue
            content = archive.read(name)
            if name.endswith('/ngsw.json'):
                manifest = json.loads(content)
                manifest.pop('timestamp', None)
                content = json.dumps(manifest, sort_keys=True).encode()
            payload[name] = hashlib.sha256(content).hexdigest()
        return payload


def compare_archives(original, rebuilt):
    before = archive_payload(original)
    after = archive_payload(rebuilt)
    return {
        'matchingEntries': sum(before[name] == after.get(name) for name in before),
        'onlyOriginal': sorted(before.keys() - after.keys()),
        'onlyReproduced': sorted(after.keys() - before.keys()),
        'changedEntries': sorted(name for name in before.keys() & after.keys()
                                 if before[name] != after[name]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--original-only', action='store_true')
    args = parser.parse_args()
    original = read(PRIOR / 'release-manifest.json')
    web = read(PRIOR / 'web-provenance.json')
    reproduction = {'status': 'IN PROGRESS', 'editions': {},
                    'excludedAndroidMetadata': ['META-INF/', 'BUNDLE-METADATA/', 'ngsw timestamp']}
    packages = []
    editions = ('personal', 'commercial')
    if not args.original_only:
        new_web = read(Path('dist/phase09r-web/build-provenance.json'))
        reproduction['node'] = new_web['node']
    for edition in editions:
        web_info = next(row for row in web['artifacts'] if row['edition'] == edition)
        native = read(PRIOR / f'android-{edition}-provenance.json')
        native_validation = Path('dist/phase09-android-artifacts', edition, 'package-verification.json')
        native_current = read(native_validation)
        write(EVIDENCE / f'android-{edition}-verification.json', native_current)
        new_validation = {row['sha256']: row for row in native_current}
        reproduction['editions'][edition] = {}
        web_original = Path(web_info['archive'])
        if not args.original_only:
            row = next(item for item in new_web['artifacts'] if item['edition'] == edition)
            old_site = read(Path(web_info['site'], 'ngsw.json'))
            new_site = read(Path(row['site'], 'ngsw.json'))
            reproduction['editions'][edition]['web'] = {
                'status': 'PASS' if old_site['hashTable'] == new_site['hashTable'] and
                old_site['appData'] == new_site['appData'] and
                row['initialBytes'] == web_info['initialBytes'] <= 500_000 else 'FAIL',
                'initialBytes': row['initialBytes'],
                'precacheAssets': len(new_site['hashTable']),
                'archive': row['archive'],
                'sha256': digest(Path(row['archive'])),
            }
        for entry in (row for row in original['archives'] if row['edition'] == edition):
            kind = entry['kind']
            is_web = kind == 'web-pwa'
            if is_web:
                path = web_original
                built_at = web['builtAt']
                signing = 'NOT APPLICABLE'
                method = 'Original archive SHA-256 and production service worker'
            else:
                details = next(row for row in native['artifacts'] if row['buildType'] == kind)
                path = Path(details['distributionPath'])
                built_at = details['builtAt']
                signing = details['signingStatus']
                validation = new_validation[entry['sha256']]
                assert validation['name'] == path.name and validation['applicationId'] == entry['applicationId']
                method = 'Android SDK metadata, package signature/alignment and Bundletool validation'
                if not args.original_only:
                    rebuilt = Path('dist/phase09r-android-reproduction', edition, path.name)
                    reproduction['editions'][edition][kind] = {
                        'path': rebuilt.as_posix(), 'sha256': digest(rebuilt),
                        'sizeBytes': rebuilt.stat().st_size, **compare_archives(path, rebuilt),
                    }
            assert entry['sha256'] == digest(path) and entry['sizeBytes'] == path.stat().st_size
            packages.append({
                **entry, 'path': path.as_posix(), 'platform': 'Web/PWA' if is_web else 'Android',
                'versionName': original['version'], 'versionCode': None if is_web else 1,
                'buildConfiguration': f'production,{edition}' if is_web else kind,
                'builtAt': built_at, 'sourceCommit': original['checkoutHead'],
                'buildNode': original['webNode'] if is_web else native['node'],
                'signingStatus': signing, 'verification': 'PASS', 'method': method,
            })
    assert len(packages) == 8 and len({row['sha256'] for row in packages}) == 8
    write(ROOT / 'release-manifest.json', {
        'sourceCommit': original['checkoutHead'], 'version': original['version'],
        'lockfileSha256': original['lockfileSha256'], 'verifiedPackages': packages,
        'candidatePurpose': 'Exact Phase 09 optimized candidate used in elapsed qualification',
        'supplementarySboms': original['sboms'], 'distributionAuthorized': False,
    })
    (ROOT / 'SHA256SUMS.txt').write_text(
        ''.join(f"{row['sha256']}  {row['path']}\n" for row in packages), encoding='ascii')
    if not args.original_only:
        reproduction['status'] = 'PASS' if all(
            row['web']['status'] == 'PASS' and all(
                not (row[kind]['onlyOriginal'] or row[kind]['onlyReproduced'] or row[kind]['changedEntries'])
                for kind in ('debug', 'release-apk', 'release-aab'))
            for row in reproduction['editions'].values()) else 'FAIL'
        write(EVIDENCE / 'reproduction.json', reproduction)
        if reproduction['status'] != 'PASS':
            raise SystemExit('One or more fresh builds differ from the original runtime payload')
    print(f'Verified {len(packages)} original archives')


if __name__ == '__main__':
    main()
