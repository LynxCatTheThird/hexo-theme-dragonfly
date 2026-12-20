// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { createHash } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const { unescapeHTML } = require('hexo-util')

const MAX_CACHE_SIZE = 500
const renderCache = new Map()
let mermaidInstancePromise = null

const MERMAID_WRAP_RE = /<div class="mermaid-wrap">\s*<pre\b([^>]*)>([\s\S]*?)<\/pre>\s*<\/div>/g
const MERMAID_CODE_RE = /<pre><code class="(?:language-)?mermaid">([\s\S]*?)<\/code><\/pre>/g
const MERMAID_CLASS_RE = /\bclass="[^"]*\bmermaid-src\b[^"]*"/
const DATA_CONFIG_RE = /\bdata-config="([^"]*)"/
const INIT_THEME_RE = /%%\{\s*init\s*:[\s\S]*?["']theme["']\s*:/

const getMermaidInstance = async () => {
  if (!mermaidInstancePromise) {
    mermaidInstancePromise = (async () => {
      const entryUrl = pathToFileURL(require.resolve('mermaid')).href
      const mod = await import(entryUrl)
      const createMermaid = mod.createMermaid || mod.default?.createMermaid
      if (typeof createMermaid === 'function') {
        const instance = createMermaid()
        instance.initialize({ startOnLoad: false })
        return instance
      }
      const mermaid = mod.default || mod
      mermaid.initialize({ startOnLoad: false })
      return mermaid
    })().catch(err => {
      mermaidInstancePromise = null
      throw err
    })
  }
  return mermaidInstancePromise
}

const parseBlockConfig = (rawConfig, log, sourceLabel) => {
  if (!rawConfig) return {}
  try {
    const parsed = JSON.parse(unescapeHTML(rawConfig))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch (err) {
    log?.warn?.(`[mermaid] failed to parse block config${sourceLabel ? ` in ${sourceLabel}` : ''}: ${err.message}`)
  }
  return {}
}

const setCache = (key, value) => {
  if (renderCache.size >= MAX_CACHE_SIZE) {
    renderCache.delete(renderCache.keys().next().value)
  }
  renderCache.set(key, value)
}

const renderMermaidBlock = async ({ source, blockConfig = {}, mermaidConfig = {}, darkmodeEnabled = true, occurrence = 0 }) => {
  const trimmed = source.trim()
  if (!trimmed) return null

  const baseOptions = (mermaidConfig.options && typeof mermaidConfig.options === 'object' && !Array.isArray(mermaidConfig.options))
    ? mermaidConfig.options
    : {}
  const lightTheme = mermaidConfig.theme?.light || 'default'
  const darkTheme = mermaidConfig.theme?.dark || 'dark'
  const hasExplicitTheme = Boolean(blockConfig.theme) || INIT_THEME_RE.test(trimmed)
  const dualTheme = Boolean(darkmodeEnabled) && !hasExplicitTheme && lightTheme !== darkTheme

  const cachePayload = JSON.stringify({
    source: trimmed,
    blockConfig,
    baseOptions,
    lightTheme,
    darkTheme,
    dualTheme
  })
  const hash = createHash('sha256').update(cachePayload).digest('hex').slice(0, 12)
  const baseId = `df-mmd-${hash}`

  let html = renderCache.get(hash)
  if (!html) {
    const mermaid = await getMermaidInstance()
    if (dualTheme) {
      const lightConfig = { ...baseOptions, ...blockConfig, theme: lightTheme }
      const darkConfig = { ...baseOptions, ...blockConfig, theme: darkTheme }
      const [lightResult, darkResult] = await Promise.all([
        mermaid.render(`${baseId}-l`, trimmed, { config: lightConfig }),
        mermaid.render(`${baseId}-d`, trimmed, { config: darkConfig })
      ])
      html = `<div class="mermaid-wrap mermaid-ssr" data-mermaid-ssr="1"><div class="mermaid-svg mermaid-svg-light">${lightResult.svg}</div><div class="mermaid-svg mermaid-svg-dark">${darkResult.svg}</div></div>`
    } else {
      const singleConfig = {
        ...baseOptions,
        ...blockConfig,
        ...(blockConfig.theme ? {} : { theme: lightTheme })
      }
      const result = await mermaid.render(baseId, trimmed, { config: singleConfig })
      html = `<div class="mermaid-wrap mermaid-ssr" data-mermaid-ssr="1"><div class="mermaid-svg">${result.svg}</div></div>`
    }
    setCache(hash, html)
  }

  if (occurrence > 0) {
    return html
      .replace(`id="${baseId}-l"`, `id="${baseId}-${occurrence}-l"`)
      .replace(`id="${baseId}-d"`, `id="${baseId}-${occurrence}-d"`)
      .replace(`id="${baseId}"`, `id="${baseId}-${occurrence}"`)
  }
  return html
}

const replaceAsync = async (str, regex, replacer) => {
  const matches = [...str.matchAll(regex)]
  if (!matches.length) return str
  const parts = []
  let offset = 0
  for (const match of matches) {
    parts.push(str.slice(offset, match.index))
    parts.push(await replacer(match))
    offset = match.index + match[0].length
  }
  parts.push(str.slice(offset))
  return parts.join('')
}

const renderMermaidHtml = async (html, { mermaidConfig = {}, darkmodeEnabled = true, log = null, sourceLabel = '' } = {}) => {
  if (typeof html !== 'string' || !html) return html
  const codeWrite = Boolean(mermaidConfig.code_write)
  const hasTag = html.includes('mermaid-src')
  const hasCode = codeWrite && html.includes('mermaid')
  if (!hasTag && !hasCode) return html

  const occurrences = new Map()
  const nextOccurrence = key => {
    const count = occurrences.get(key) || 0
    occurrences.set(key, count + 1)
    return count
  }

  let out = html
  if (hasTag) {
    out = await replaceAsync(out, MERMAID_WRAP_RE, async match => {
      const [full, attrs, inner] = match
      if (!MERMAID_CLASS_RE.test(attrs)) return full
      const rawConfig = attrs.match(DATA_CONFIG_RE)?.[1] || ''
      const blockConfig = parseBlockConfig(rawConfig, log, sourceLabel)
      const source = unescapeHTML(inner)
      try {
        const rendered = await renderMermaidBlock({
          source,
          blockConfig,
          mermaidConfig,
          darkmodeEnabled,
          occurrence: nextOccurrence(source.trim() + '|' + rawConfig)
        })
        return rendered || full
      } catch (err) {
        log?.warn?.(`[mermaid] SSR render failed${sourceLabel ? ` in ${sourceLabel}` : ''}: ${err.message || err}`)
        return full
      }
    })
  }

  if (codeWrite && out.includes('mermaid')) {
    out = await replaceAsync(out, MERMAID_CODE_RE, async match => {
      const [full, inner] = match
      const source = unescapeHTML(inner)
      try {
        const rendered = await renderMermaidBlock({
          source,
          blockConfig: {},
          mermaidConfig,
          darkmodeEnabled,
          occurrence: nextOccurrence(source.trim())
        })
        return rendered || full
      } catch (err) {
        log?.warn?.(`[mermaid] SSR render failed${sourceLabel ? ` in ${sourceLabel}` : ''}: ${err.message || err}`)
        return full
      }
    })
  }

  return out
}

const clearMermaidCache = () => {
  renderCache.clear()
}

module.exports = {
  renderMermaidBlock,
  renderMermaidHtml,
  clearMermaidCache
}
