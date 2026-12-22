// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const toArray = collection => {
  if (!collection) return []
  if (Array.isArray(collection)) return collection
  if (Array.isArray(collection.data)) return collection.data
  if (typeof collection.toArray === 'function') return collection.toArray()
  return Array.from(collection)
}

const hasEncryptedDocs = locals => {
  if (!locals) return true
  const groups = [locals.posts, locals.pages, locals.hidden_posts]
  for (const group of groups) {
    for (const doc of toArray(group)) {
      if (!doc) continue
      if (doc.encrypt === true) return true
      if (typeof doc.content === 'string' && doc.content.includes('df-encrypt-box')) return true
    }
  }
  return false
}

const hasShuoshuoPage = locals => {
  if (!locals) return false
  for (const page of toArray(locals.pages)) {
    if (page && page.type === 'shuoshuo') return true
  }
  return false
}

const resolveActiveBrowserEntries = (themeConfig = {}, locals = null) => {
  const active = new Set(['main', 'utils'])

  if (themeConfig.navigation?.enable) active.add('navigation')
  if (themeConfig.charts?.echarts?.enable) active.add('echarts_runtime')
  if (themeConfig.charts?.mermaid?.enable) active.add('mermaid_runtime')
  if (themeConfig.charts?.chartjs?.enable) active.add('chartjs_runtime')
  if (themeConfig.home?.subtitle?.enable) active.add('subtitle_runtime')
  if (themeConfig.aside?.card_newest_comments?.enable && themeConfig.comments?.use?.length) {
    active.add('newest_comments')
  }

  const searchUse = themeConfig.search?.use
  if (searchUse === 'minisearch' || searchUse === 'fuse' || searchUse === 'pagefind') {
    active.add(searchUse)
  }

  if (themeConfig.encrypt?.enable !== false && hasEncryptedDocs(locals)) {
    active.add('encrypt_runtime')
  }

  if (hasShuoshuoPage(locals)) {
    active.add('shuoshuo_runtime')
  }

  return active
}

const selectBrowserManifestFiles = (manifest, themeConfig = {}, locals = null) => {
  if (!manifest || !Array.isArray(manifest.files)) return []
  const activeEntries = resolveActiveBrowserEntries(themeConfig, locals)
  const reachable = new Set()
  const queue = []

  for (const key of activeEntries) {
    const entryPath = manifest.entries?.[key]
    if (entryPath && !reachable.has(entryPath)) {
      reachable.add(entryPath)
      queue.push(entryPath)
    }
  }

  const imports = manifest.imports || {}
  while (queue.length) {
    const current = queue.shift()
    const deps = imports[current]
    if (!Array.isArray(deps)) continue
    for (const dep of deps) {
      const depPath = dep?.path
      if (depPath && !reachable.has(depPath)) {
        reachable.add(depPath)
        queue.push(depPath)
      }
    }
  }

  return manifest.files.filter(file => {
    const filePath = file?.path
    if (!filePath) return false
    if (filePath.startsWith('licenses/dragonfly/')) return true
    if (reachable.has(filePath)) return true
    if (filePath.endsWith('.map') && reachable.has(filePath.slice(0, -4))) return true
    return false
  })
}

if (typeof hexo !== 'undefined' && hexo?.extend?.generator) {
  hexo.extend.generator.register('dragonfly_browser_assets', function (locals) {
    const manifest = this.theme?.config?.browser_manifest
    const selected = selectBrowserManifestFiles(manifest, this.theme?.config, locals)
    return selected.map(file => ({
      path: file.path,
      data: fs.readFileSync(path.join(__dirname, '../../dist/source', file.path))
    }))
  })
}

module.exports = {
  resolveActiveBrowserEntries,
  selectBrowserManifestFiles
}
