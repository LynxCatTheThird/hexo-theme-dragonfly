// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { createMinifier, matchesExclude, normalizePath } = require('../common/minify')

const minifier = createMinifier()

function isMinifyActive (hexo) {
  const cfg = hexo?.theme?.config?.minify
  if (!cfg || cfg.enable !== true) return false
  const cmd = hexo?.env?.cmd
  if (cfg.skip_server !== false && (cmd === 'server' || cmd === 's')) return false
  return true
}

function readStream (stream) {
  if (!stream) return Promise.resolve('')
  if (typeof stream === 'string') return Promise.resolve(stream)
  if (Buffer.isBuffer(stream)) return Promise.resolve(stream.toString('utf8'))
  return new Promise((resolve, reject) => {
    const chunks = []
    stream.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    stream.on('error', reject)
  })
}

function isPrebuiltThemeAsset (routePath, themeConfig) {
  const normalized = normalizePath(routePath)
  if (normalized === 'css/index.css' && !themeConfig?.cdn?.development) return true
  if (normalized.startsWith('js/build/production/')) return true
  return false
}

async function minifyRoutes (hexo) {
  if (!isMinifyActive(hexo)) return
  const themeConfig = hexo.theme.config || {}
  const cfg = themeConfig.minify || {}
  const exclude = cfg.exclude || []
  const routes = hexo.route.list()

  for (const routePath of routes) {
    const normalized = normalizePath(routePath)
    if (isPrebuiltThemeAsset(normalized, themeConfig)) continue
    if (matchesExclude(normalized, exclude)) continue

    let transform = null
    if (cfg.css !== false && normalized.endsWith('.css')) transform = minifier.minifyCss
    else if (cfg.js !== false && normalized.endsWith('.js')) transform = minifier.minifyJs
    else if (cfg.json !== false && normalized.endsWith('.json')) transform = minifier.minifyJson
    if (!transform) continue

    const raw = await readStream(hexo.route.get(routePath))
    if (!raw) continue
    const minified = transform(raw)
    if (minified && minified.length < raw.length) {
      hexo.route.set(routePath, minified)
    }
  }
}

if (typeof hexo !== 'undefined' && hexo?.extend?.filter) {
  hexo.extend.filter.register('after_render:html', (html, data) => {
    if (!isMinifyActive(hexo)) return html
    const cfg = hexo.theme.config.minify || {}
    if (cfg.html === false) return html
    const routePath = data?.path ? normalizePath(data.path) : ''
    if (routePath && matchesExclude(routePath, cfg.exclude)) return html
    return minifier.minifyHtml(html)
  }, 99)

  hexo.extend.filter.register('after_generate', () => minifyRoutes(hexo), 99)
}

module.exports = {
  isMinifyActive,
  isPrebuiltThemeAsset,
  minifyRoutes
}
