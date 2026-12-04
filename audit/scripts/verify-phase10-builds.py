from pathlib import Path
import hashlib, json, os, re, subprocess, zipfile
from datetime import datetime, timezone

root=Path.cwd().resolve()
android=root/'dist/android'
audit=root/'audit/phase-10-ui-refinement'
sdk=Path(os.environ.get('ANDROID_HOME',str(Path(os.environ['LOCALAPPDATA'])/'Android/Sdk')))
buildtools=sorted((sdk/'build-tools').iterdir(), key=lambda v: tuple(int(x) for x in v.name.split('.') if x.isdigit()))[-1]
def sha(data):
 return hashlib.sha256(data).hexdigest()
records=[]
for edition in ['personal','commercial']:
 apk=android/f'Ludo-Arena-{edition.title()}-UI-Refined.apk'
 site=(root/'dist/web'/edition/'browser').resolve()
 assert site.is_relative_to(root/'dist/web')
 signer=subprocess.check_output([str(buildtools/'apksigner.bat'),'verify','--verbose','--print-certs',str(apk)],text=True)
 package=subprocess.check_output([str(buildtools/'aapt2.exe'),'dump','badging',str(apk)],text=True,encoding='utf-8')
 appid=re.search(r"^package: name='([^']+)'",package).group(1)
 assert appid=='com.smvmsoftware.ludoarena'+('.commercial' if edition=='commercial' else '')
 assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in signer
 with zipfile.ZipFile(apk) as z:
  assert z.testzip() is None
  assets={name.removeprefix('assets/public/'):z.read(name) for name in z.namelist() if name.startswith('assets/public/') and not name.endswith('/')}
  manifest=json.loads(assets['ngsw.json'])
  assert manifest['appData']['edition']==edition
  for route,digest in manifest['hashTable'].items():
   assert hashlib.sha1(assets[route.lstrip('/')]).hexdigest()==digest
  for file in site.rglob('*'):
   if not file.is_file():continue
   rel=file.relative_to(site).as_posix()
   if rel not in assets:
    # Earlier copies of optimized assets can leave superseded content-addressed chunks.
    assert re.fullmatch(r'(chunk|main)-[A-Z0-9]+\.js',rel),rel
    archive=root/'dist/phase10-superseded'/edition/rel
    archive.parent.mkdir(parents=True,exist_ok=True)
    if archive.exists(): assert archive.read_bytes()==file.read_bytes()
    file.replace(archive)
   else: assert file.read_bytes()==assets[rel],rel
  for route in manifest['hashTable']:
   assert (site/route.lstrip('/')).is_file(),route
  expectedIcons=['ic_launcher','ic_launcher_round','ic_launcher_foreground','splash_brand_icon']
  assert all(any('/'+icon+'.' in name for name in z.namelist()) for icon in expectedIcons)
  records.append(dict(edition=edition,applicationId=appid,path=apk.relative_to(root).as_posix(),bytes=apk.stat().st_size,sha256=sha(apk.read_bytes()),web=site.relative_to(root).as_posix(),precacheEntries=len(manifest['hashTable']),ngswSha256=sha(assets['ngsw.json']),signerSha256=re.search('certificate SHA-256 digest: (\\w+)',signer).group(1),debugSigned=True,packagedBrandResources=expectedIcons))
 (audit/'evidence'/f'{edition}-apksigner.txt').write_text(signer)
 (audit/'evidence'/f'{edition}-badging.txt').write_text(package,encoding='utf8')
result=dict(verifiedAt=datetime.now(timezone.utc).isoformat(),sourceCommit=subprocess.check_output(['git','log','-1','--format=%H','--','src/app','src/styles.css','android/app/src/main/res']).decode().strip(),artifacts=records)
for target in [android/'BUILD_MANIFEST.json',audit/'19_ANDROID_ARTIFACT_MANIFEST.json']:
 target.write_text(json.dumps(result,indent=2)+'\n')
(android/'SHA256SUMS.txt').write_text(''.join(r['sha256']+'  '+Path(r['path']).name+'\n' for r in records))
