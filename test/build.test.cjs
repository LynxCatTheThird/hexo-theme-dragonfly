// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawnSync } = require('node:child_process')
const { build } = require('../tools/build.cjs')
const { packArchive } = require('../tools/pm.cjs')
const root = path.resolve(__dirname, '..')

test('production and development builds include every module dependency and source map', () => {
  for (const development of [false, true]) {
    const manifest = build({ development })
    const files = new Set(manifest.files.map(file => file.path))
    for (const entry of Object.values(manifest.entries)) assert.ok(files.has(entry), entry)
    for (const [entry, imports] of Object.entries(manifest.imports)) {
      for (const dependency of imports) assert.ok(files.has(dependency.path), `${entry} -> ${dependency.path}`)
    }
    for (const file of manifest.files) {
      assert.ok(fs.existsSync(path.join(root, 'dist/source', file.path)))
      if (file.path.endsWith('.js')) assert.ok(files.has(file.path + '.map'))
    }
    assert.ok(files.has('entries') || manifest.entries.minisearch)
    assert.ok(files.has(manifest.entries.minisearch), 'minisearch entry')
    assert.ok(files.has(manifest.entries.fuse), 'fuse entry')
    assert.ok(files.has(manifest.entries.pagefind), 'pagefind entry')
    assert.ok([...files].some(file => /chunks\/article-/.test(file)))
    assert.ok([...files].some(file => /chunks\/gallery-/.test(file)))
    assert.deepEqual(manifest.imports[manifest.entries.utils], [])
  }
})

test('consumer package contains the complete production graph and no test output', () => {
  const manifest = build()
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'dragonfly-pack-'))
  let files
  try {
    const { filename: archive } = packArchive(root, cache, { env: { ...process.env, npm_config_cache: path.join(cache, 'cache') } })
    assert.ok(archive, 'package manager pack must produce a consumer archive')
    const listing = spawnSync('tar', ['-tzf', path.join(cache, archive)], { encoding: 'utf8' })
    assert.equal(listing.status, 0, listing.stderr)
    files = new Set(listing.stdout.trim().split('\n').map(file => file.replace(/^package\//, '')))
  } finally { fs.rmSync(cache, { recursive: true, force: true }) }
  for (const file of manifest.files) assert.ok(files.has('dist/source/' + file.path), file.path)
  assert.ok(files.has('tools/build.cjs'))
  assert.ok(files.has('browser/main.js'))
  for (const file of ['LICENSE', 'NOTICE', 'LICENSES/melody-MIT.txt', 'LICENSES/next-MIT.txt', 'LICENSES/minisearch-MIT.txt', 'LICENSES/fuse-Apache-2.0.txt', 'LICENSES/pagefind-MIT.txt', 'LICENSES/lorc-CC-BY-3.0.txt', 'source/img/dragonfly.svg.license', 'source/img/favicon.ico.license', 'dist/source/licenses/dragonfly/NOTICE', 'dist/source/licenses/dragonfly/LICENSES/melody-MIT.txt', 'dist/source/licenses/dragonfly/LICENSES/next-MIT.txt', 'dist/source/licenses/dragonfly/LICENSES/minisearch-MIT.txt', 'dist/source/licenses/dragonfly/LICENSES/fuse-Apache-2.0.txt', 'dist/source/licenses/dragonfly/LICENSES/pagefind-MIT.txt', 'dist/source/licenses/dragonfly/LICENSES/lorc-CC-BY-3.0.txt']) assert.ok(files.has(file), file)
  assert.ok(!files.has('LICENSES/prism-MIT.txt'))
  assert.ok(!files.has('LICENSES/prism-themes-MIT.txt'))
  assert.ok(!files.has('LICENSES/shiki-MIT.txt'))
  assert.ok(!files.has('LICENSES/hexo-blog-encrypt-MIT.txt'))
  const expectedLicenseFiles = new Set(manifest.files.filter(file => file.path.startsWith('licenses/dragonfly/')).map(file => 'dist/source/' + file.path))
  const packedLicenseFiles = [...files].filter(file => file.startsWith('dist/source/licenses/dragonfly/'))
  assert.deepEqual(packedLicenseFiles.sort(), [...expectedLicenseFiles].sort(), 'dist/source/licenses/dragonfly must not keep stale deleted license files')
  assert.ok(![...files].some(file => /^(test\/|\.github\/)|(package-lock\.json|pnpm-lock\.yaml)$|\.tgz$|\/development\//.test(file)))
})
