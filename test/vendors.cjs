// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const { load: loadYAML } = require('js-yaml')
const plugins = loadYAML(fs.readFileSync(path.join(__dirname, '../plugins.yml'), 'utf8'))
const types = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' }

const resolveVendorBase = name => {
  const direct = path.resolve(__dirname, '../node_modules', name)
  if (fs.existsSync(direct)) return direct
  // 兼容 pnpm 严格隔离下的嵌套依赖（例如 mathjax -> @mathjax/mathjax-newcm-font）。
  for (const host of ['mathjax', '@mathjax/src']) {
    try {
      const hostRequire = createRequire(require.resolve(`${host}/package.json`))
      return path.dirname(hostRequire.resolve(`${name}/package.json`))
    } catch {}
  }
  return direct
}

// 将公开资源地址映射到本地安装的真实发行文件。
module.exports = async (context, { allowCustom = false } = {}) => {
  if (process.env.TEST_REAL_CDN) return
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.hostname === 'dragonfly-assets.test') {
      const file = path.resolve(__dirname, '..', url.pathname.slice(1))
      if (!file.startsWith(path.resolve(__dirname, '../dist/source') + path.sep)) throw new Error(`Invalid internal asset ${url}`)
      return route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(file) })
    }
    let match
    if (url.hostname === 'registry.npmmirror.com') match = url.pathname.match(/^\/(@[^/]+\/[^/]+|[^/]+)\/[^/]+\/files\/(.+)$/)
    else if (['cdn.jsdelivr.net', 'unpkg.com'].includes(url.hostname)) match = url.pathname.match(/^\/(?:npm\/)?(@[^/]+\/[^/@]+|[^/@]+)(?:@[^/]+)?\/(.+)$/)
    else if (['cdnjs.cloudflare.com', 's4.zstatic.net'].includes(url.hostname)) {
      const cdnjs = url.pathname.match(/^\/ajax\/libs\/([^/]+)\/[^/]+\/(.+)$/)
      const data = cdnjs && Object.values(plugins).find(data => (data.other_name || data.name) === cdnjs[1])
      if (data) match = [null, data.name, (data.file.match(/^(?:lib|dist|browser)\//)?.[0] || '') + cdnjs[2]]
    }
    else match = url.pathname.match(/\/pluginsSrc\/(@[^/]+\/[^/]+|[^/]+)\/(.+)$/)
    if (!match) return route.fallback()
    const [, name, asset] = match
    if (allowCustom && !Object.values(plugins).some(plugin => plugin.name === name)) return route.fallback()
    const pkgDir = resolveVendorBase(name)
    let file = path.resolve(pkgDir, asset)
    // CDN 压缩文件映射到本地发行文件；浏览器测试验证 URL 规则与运行行为。
    if (['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 's4.zstatic.net'].includes(url.hostname) && !fs.existsSync(file)) file = file.replace(/\.min\.(js|css)$/, '.$1')
    const base = pkgDir + path.sep
    if (!file.startsWith(base) || !fs.existsSync(file)) throw new Error(`Missing test vendor: ${name}/${asset}`)
    await route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(file) })
  })
}
