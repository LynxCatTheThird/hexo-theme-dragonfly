// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const esbuild = require('esbuild')
const { resolveFaIcon } = require('../scripts/common/icons')
const root = path.resolve(__dirname, '..')
const digest = data => crypto.createHash('sha256').update(data).digest('hex')

// 浏览器动态创建或切换的 UI 图标清单：按具名导出供 esbuild 按 chunk 自动 tree-shaking。
const UI_ICON_SPECS = {
  ICON_SIGN_OUT: 'fas fa-sign-out-alt',
  ICON_SEARCH: 'fas fa-search',
  ICON_COMMENTS: 'fa-solid fa-comments',
  ICON_CHEVRON_LEFT: 'fa-solid fa-chevron-left',
  ICON_CHEVRON_RIGHT: 'fa-solid fa-chevron-right',
  ICON_CIRCLE_EXCLAMATION: 'fa-solid fa-circle-exclamation',
  ICON_FOLDER_OPEN: 'fas fa-folder-open',
  ICON_ANGLE_LEFT: 'fas fa-angle-left',
  ICON_ANGLE_RIGHT: 'fas fa-angle-right',
  ICON_LOCK: 'fas fa-lock',
  ICON_UNLOCK: 'fas fa-unlock',
  ICON_FOLDER: 'fas fa-folder',
  ICON_TIMES: 'fas fa-times',
  ICON_HISTORY: 'fas fa-history',
  ICON_ARROW_DOWN: 'fa-solid fa-arrow-down',
  ICON_EYE: 'fas fa-eye',
  ICON_EYE_SLASH: 'fas fa-eye-slash',
  ICON_ANGLE_DOWN: 'fas fa-angle-down',
  ICON_PASTE: 'fas fa-paste',
  ICON_EXPAND: 'fa-solid fa-up-right-and-down-left-from-center',
  ICON_COMPRESS: 'fa-solid fa-down-left-and-up-right-to-center',
  ICON_ANGLE_DOUBLE_DOWN: 'fas fa-angle-double-down'
}

function buildUiIconsModuleSource () {
  const lines = [
    '// SPDX-License-Identifier: Apache-2.0',
    '// 由 tools/build.cjs 自动从 @fortawesome/fontawesome-free 同步生成；请勿手动修改。'
  ]
  for (const [exportName, className] of Object.entries(UI_ICON_SPECS)) {
    const icon = resolveFaIcon(className)
    if (!icon) throw new Error(`Missing Font Awesome UI icon for ${exportName} (${className})`)
    lines.push(`export const ${exportName} = ${JSON.stringify([icon.viewBox, icon.d])}`)
  }
  return lines.join('\n') + '\n'
}

function syncUiIconsModule () {
  const filePath = path.join(root, 'browser/shared/ui-icons.js')
  const expected = buildUiIconsModuleSource()
  let current = null
  try {
    current = fs.readFileSync(filePath, 'utf8')
  } catch {}
  if (current !== expected) {
    fs.writeFileSync(filePath, expected)
  }
  return expected
}
const entries = {
  main: 'main.js',
  utils: 'utils.js',
  navigation: 'navigation.js',
  echarts_runtime: 'echarts.js',
  mermaid_runtime: 'mermaid.js',
  chartjs_runtime: 'chartjs.js',
  subtitle_runtime: 'subtitle.js',
  shuoshuo_runtime: 'shuoshuo.js',
  newest_comments: 'newest-comments.js',
  encrypt_runtime: 'encrypt.js',
  minisearch: 'search/minisearch.js',
  fuse: 'search/fuse.js',
  pagefind: 'search/pagefind.js'
}

function build ({ development = false } = {}) {
  const mode = development ? 'development' : 'production'
  const target = path.join(root, 'dist/source/js/build', mode)
  const manifestPath = path.join(root, 'dist', `manifest-${mode}.json`)
  syncUiIconsModule()
  const sources = fs.readdirSync(path.join(root, 'browser'), { recursive: true })
    .map(file => file.split(path.sep).join('/'))
    .filter(file => file.endsWith('.js'))
    .sort()
  const licensesDir = path.join(root, 'LICENSES')
  const licenseFiles = fs.readdirSync(licensesDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.startsWith('.'))
    .map(entry => `LICENSES/${entry.name}`)
    .sort()
  const notices = ['LICENSE', 'NOTICE', ...licenseFiles]
  const pkgMeta = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const pkgDigestInput = JSON.stringify({ name: pkgMeta.name, version: pkgMeta.version, dependencies: pkgMeta.dependencies || {} })
  const sourceHash = digest([mode, fs.readFileSync(__filename), pkgDigestInput, ...notices.flatMap(file => [file, fs.readFileSync(path.join(root, file))]), ...sources.flatMap(file => [file, fs.readFileSync(path.join(root, 'browser', file))])].join('\0'))
  try {
    // 输入未变仍需校验每个输出，修复被删除或被外部修改的构建文件。
    const previous = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    if (
      previous.sourceHash === sourceHash &&
      Object.keys(entries).every(key => typeof previous.entries?.[key] === 'string') &&
      previous.files.every(file => digest(fs.readFileSync(path.join(root, 'dist/source', file.path))) === file.sha256)
    ) return previous
  } catch {}
  const result = esbuild.buildSync({
    absWorkingDir: root,
    entryPoints: Object.fromEntries(Object.entries(entries).map(([name, file]) => [name, `browser/${file}`])),
    outdir: target, entryNames: '[name]-[hash]', chunkNames: 'chunks/[name]-[hash]',
    bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'es2020',
    minify: !development, sourcemap: true, metafile: true, write: false, legalComments: 'eof',
    banner: { js: '/*! Dragonfly | Apache-2.0；原作者与第三方许可见随附 licenses/dragonfly/NOTICE。 */' }
  })
  const route = file => path.relative(path.join(root, 'dist/source'), path.resolve(root, file)).split(path.sep).join('/')
  const manifest = { package: 'hexo-theme-dragonfly', version: require('../package.json').version, mode, sourceHash, entries: {}, files: [], imports: {} }
  for (const [file, info] of Object.entries(result.metafile.outputs)) {
    if (info.entryPoint && !file.endsWith('.map')) {
      const name = Object.keys(entries).find(key => info.entryPoint === `browser/${entries[key]}`)
      if (name) manifest.entries[name] = route(file)
    }
    manifest.imports[route(file)] = info.imports.filter(item => !item.external).map(item => ({ path: route(item.path), kind: item.kind }))
  }
  if (manifest.imports[manifest.entries.utils].length) throw new Error('The synchronous dragonfly compatibility bundle must not import ESM dependencies')
  // 清理只影响本地构建目录；部署端仍需保留供旧页面读取的历史版本。
  fs.rmSync(target, { recursive: true, force: true })
  fs.rmSync(path.join(root, 'dist/source/licenses/dragonfly'), { recursive: true, force: true })
  for (const file of notices) result.outputFiles.push({ path: path.join(root, 'dist/source/licenses/dragonfly', file), contents: fs.readFileSync(path.join(root, file)) })
  for (const file of result.outputFiles) {
    fs.mkdirSync(path.dirname(file.path), { recursive: true })
    fs.writeFileSync(file.path, file.contents)
    manifest.files.push({ path: route(file.path), bytes: file.contents.length, sha256: digest(file.contents) })
  }
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true })
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}
module.exports = { build }
if (require.main === module) {
  const manifest = build({ development: process.argv.includes('--development') })
  console.log(`Built ${manifest.mode}: ${manifest.files.length} files, ${manifest.files.reduce((sum, file) => sum + file.bytes, 0)} bytes including source maps`)
}
