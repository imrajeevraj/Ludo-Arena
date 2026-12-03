import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { editions, readJson, sha256 } from './release-checks.mjs';

const [output, webRoot, personalRoot, commercialRoot, sbomRoot] = process.argv.slice(2);
assert.ok([output, webRoot, personalRoot, commercialRoot, sbomRoot].every(Boolean),
  'Expected output, Web directory, Personal Android directory, Commercial Android directory, and SBOM directory');

function findOne(root, name) {
  const found = readdirSync(root, { recursive: true })
    .filter(entry => path.basename(entry) === name);
  assert.equal(found.length, 1, `Expected one ${name} under ${root}`);
  return path.join(root, found[0]);
}

function verifyArtifact(directory, fileName, expectedSha256) {
  assert.equal(path.basename(fileName), fileName);
  const file = path.join(directory, fileName);
  assert.equal(sha256(file), expectedSha256, `SHA-256 mismatch for ${fileName}`);
  return { fileName, sizeBytes: statSync(file).size, sha256: expectedSha256 };
}

const webProof = findOne(webRoot, 'build-provenance.json');
const web = readJson(webProof);
assert.equal(web.workingTreeDirty, false);
assert.match(web.checkoutHead, /^[a-f0-9]{40}$/);
assert.match(web.lockfileSha256, /^[a-f0-9]{64}$/);
assert.deepEqual(web.artifacts.map(row => row.edition).sort(), [...editions].sort());
const archives = web.artifacts.map(row => {
  assert.ok(row.initialBytes <= 500_000);
  return { ...verifyArtifact(path.dirname(webProof), path.basename(row.archive), row.sha256),
    edition: row.edition, kind: 'web-pwa', initialBytes: row.initialBytes };
});

for (const [index, root] of [personalRoot, commercialRoot].entries()) {
  const edition = editions[index];
  const proof = findOne(root, 'build-provenance.json');
  const build = readJson(proof);
  assert.equal(build.edition, edition);
  assert.equal(build.workingTreeDirty, false);
  assert.equal(build.checkoutHead, web.checkoutHead);
  assert.equal(build.version, web.version);
  assert.equal(build.lockfileSha256, web.lockfileSha256);
  assert.deepEqual(build.artifacts.map(row => row.signingStatus).sort(),
    ['DEBUG_SIGNED', 'UNSIGNED_NOT_DISTRIBUTABLE', 'UNSIGNED_REQUIRES_UPLOAD_KEY']);
  const verified = readJson(path.join(path.dirname(proof), 'package-verification.json'));
  for (const row of build.artifacts) {
    const artifact = verifyArtifact(path.dirname(proof), row.artifactName, row.sha256);
    const inspection = verified.find(entry => entry.name === artifact.fileName);
    assert.equal(inspection?.sha256, row.sha256);
    assert.equal(artifact.sizeBytes, row.sizeBytes);
    if (row.buildType === 'release-aab') assert.equal(inspection.bundletoolValidation, 'PASS');
    archives.push({ ...artifact, edition, kind: row.buildType, signingStatus: row.signingStatus,
      applicationId: inspection.applicationId, node: build.node });
  }
}

const sboms = ['web-sbom.json', 'android-sbom.json'].map(name => {
  const file = findOne(sbomRoot, name);
  const bom = readJson(file);
  assert.equal(bom.bomFormat, 'CycloneDX');
  assert.equal(bom.metadata.component.version, web.version);
  return { fileName: name, sha256: sha256(file), components: bom.components.length };
});
mkdirSync(path.dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify({ version: web.version, checkoutHead: web.checkoutHead,
  lockfileSha256: web.lockfileSha256, webNode: web.node, archives, sboms }, null, 2) + '\n');
