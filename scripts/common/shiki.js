// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const DEFAULT_THEMES = {
  light: 'material-theme-lighter',
  dark: 'material-theme-darker'
}

const rCommentEscape = /(<!--[\s\S]*?-->)/g
const rBacktick = /^((?:(?:[^\S\r\n]*>){0,3}|[-*+]|[0-9]+\.)[^\S\r\n]*)(`{3,}|~{3,})[^\S\r\n]*((?:.*?[^`\s])?)[^\S\r\n]*\n((?:[\s\S]*?\n)?)(?:(?:[^\S\r\n]*>){0,3}[^\S\r\n]*)\2[^\S\r\n]?(\n+|$)/gm
const rAdditionalOptions = /\s((?:line_number|line_threshold|first_line|wrap|mark|language_attr|highlight):\S+)/g
const rCodeTag = /\{%\s*(?:codeblock|include_code)\b([^%]*?)%\}/g
const rCodeTagLang = /\blang:([^\s"']+)/i

let shikiModulePromise = null
let highlighter = null
let loadQueue = Promise.resolve()
const loadedThemes = new Set()
const loadedLangs = new Set()
const warnedKeys = new Set()

const escapeHTML = str => String(str)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const stripIndent = str => {
  const matches = str.match(/^[ \t]*(?=\S)/gm)
  if (!matches) return str
  const indent = matches.reduce((min, item) => Math.min(min, item.length), Infinity)
  if (indent === 0 || !Number.isFinite(indent)) return str
  return str.replace(new RegExp(`^[ \\t]{${indent}}`, 'gm'), '')
}

const replaceLeadingTabs = (str, tab) => str.replace(/^\t+/, match => tab.repeat(match.length))

const warnOnce = (hexo, key, message) => {
  if (warnedKeys.has(key)) return
  warnedKeys.add(key)
  if (hexo?.log?.warn) hexo.log.warn(message)
}

const loadShikiModule = () => {
  if (!shikiModulePromise) {
    shikiModulePromise = import('shiki')
  }
  return shikiModulePromise
}

const resolveShikiConfig = hexo => {
  const themeShiki = hexo?.theme?.config?.code_blocks?.shiki || {}
  const siteShiki = hexo?.config?.shiki || {}
  const themeThemes = themeShiki.themes || {}
  const siteThemes = siteShiki.themes || {}
  const light = String(siteThemes.light || themeThemes.light || DEFAULT_THEMES.light).trim() || DEFAULT_THEMES.light
  const dark = String(siteThemes.dark || themeThemes.dark || DEFAULT_THEMES.dark).trim() || DEFAULT_THEMES.dark

  const rawExcludes = Array.isArray(siteShiki.exclude_languages)
    ? siteShiki.exclude_languages
    : Array.isArray(themeShiki.exclude_languages)
      ? themeShiki.exclude_languages
      : []

  return {
    themes: { light, dark },
    line_number: siteShiki.line_number ?? themeShiki.line_number ?? true,
    line_threshold: Number(siteShiki.line_threshold ?? themeShiki.line_threshold ?? 0) || 0,
    tab_replace: String(siteShiki.tab_replace ?? themeShiki.tab_replace ?? ''),
    exclude_languages: rawExcludes.map(lang => String(lang || '').trim().toLowerCase()).filter(Boolean),
    strip_indent: siteShiki.strip_indent ?? themeShiki.strip_indent ?? true,
    wrap: siteShiki.wrap ?? themeShiki.wrap ?? true
  }
}

const getEffectiveExcludes = (cfg, hexo) => {
  const excludes = new Set(cfg.exclude_languages)
  const mermaidCfg = hexo?.theme?.config?.charts?.mermaid
  if (mermaidCfg?.enable && mermaidCfg?.code_write) {
    excludes.add('mermaid')
  }
  return excludes
}

const extractCodeLanguages = markdown => {
  if (typeof markdown !== 'string' || !markdown) {
    return { hasCodeBlock: false, langs: [] }
  }
  const normalized = markdown.replace(/\r\n/g, '\n')
  const withoutComments = normalized.replace(rCommentEscape, '')
  const langs = new Set()
  let hasCodeBlock = false

  if (withoutComments.includes('```') || withoutComments.includes('~~~')) {
    rBacktick.lastIndex = 0
    let match
    while ((match = rBacktick.exec(withoutComments)) !== null) {
      hasCodeBlock = true
      const rawArgs = (match[3] || '').replace(rAdditionalOptions, '')
      const beforeEq = rawArgs.split('=').shift() || ''
      const firstToken = beforeEq.trim().split(/\s+/)[0]
      if (firstToken) langs.add(firstToken.toLowerCase())
    }
  }

  if (withoutComments.includes('{%')) {
    rCodeTag.lastIndex = 0
    let match
    while ((match = rCodeTag.exec(withoutComments)) !== null) {
      hasCodeBlock = true
      const langMatch = rCodeTagLang.exec(match[1] || '')
      if (langMatch && langMatch[1]) {
        langs.add(langMatch[1].toLowerCase())
      }
    }
  }

  return { hasCodeBlock, langs: [...langs] }
}

const resolveThemeName = (shiki, themeName, fallback, hexo) => {
  const name = String(themeName || '').trim()
  if (name && shiki.bundledThemes && Object.prototype.hasOwnProperty.call(shiki.bundledThemes, name)) {
    return name
  }
  if (name && name !== fallback) {
    warnOnce(hexo, `theme:${name}`, `[dragonfly/shiki] Unknown Shiki theme "${name}", falling back to "${fallback}".`)
  }
  return fallback
}

const resolveLangName = (shiki, rawLang) => {
  const normalized = String(rawLang || '').trim().toLowerCase()
  if (!normalized || normalized === 'plain' || normalized === 'plaintext' || normalized === 'text' || normalized === 'txt') {
    return 'text'
  }
  if (shiki.bundledLanguages && Object.prototype.hasOwnProperty.call(shiki.bundledLanguages, normalized)) {
    return normalized
  }
  if (shiki.bundledLanguagesAlias && Object.prototype.hasOwnProperty.call(shiki.bundledLanguagesAlias, normalized)) {
    return normalized
  }
  return 'text'
}

const ensureShikiLoaded = ({ themes = [], langs = [], hexo } = {}) => {
  const run = async () => {
    const shiki = await loadShikiModule()
    const safeLight = resolveThemeName(shiki, themes[0], DEFAULT_THEMES.light, hexo)
    const safeDark = resolveThemeName(shiki, themes[1], DEFAULT_THEMES.dark, hexo)
    const wantedThemes = [...new Set([safeLight, safeDark])]
    const wantedLangs = [...new Set(
      langs
        .map(lang => resolveLangName(shiki, lang))
        .filter(lang => lang !== 'text')
    )]

    if (!highlighter) {
      highlighter = await shiki.createHighlighter({
        themes: wantedThemes,
        langs: wantedLangs
      })
      wantedThemes.forEach(t => loadedThemes.add(t))
      wantedLangs.forEach(l => loadedLangs.add(l))
      return highlighter
    }

    const missingThemes = wantedThemes.filter(t => !loadedThemes.has(t))
    if (missingThemes.length) {
      await highlighter.loadTheme(...missingThemes)
      missingThemes.forEach(t => loadedThemes.add(t))
    }

    const missingLangs = wantedLangs.filter(l => !loadedLangs.has(l))
    if (missingLangs.length) {
      await highlighter.loadLanguage(...missingLangs)
      missingLangs.forEach(l => loadedLangs.add(l))
    }

    return highlighter
  }

  const next = loadQueue.then(run, run)
  loadQueue = next.catch(() => {})
  return next
}

const serializeHtmlStyle = styleObj => {
  if (!styleObj || typeof styleObj !== 'object') return ''
  const parts = []
  for (const [key, value] of Object.entries(styleObj)) {
    if (value !== undefined && value !== null && value !== '') {
      parts.push(`${key}:${value}`)
    }
  }
  return parts.join(';')
}

const sanitizeClassToken = str => String(str || '')
  .toLowerCase()
  .replace(/[^a-z0-9_-]/g, '')

const highlightShiki = (code, options = {}, hexo) => {
  if (typeof code !== 'string') {
    throw new TypeError('code must be a string!')
  }
  const cfg = resolveShikiConfig(hexo)
  const rawLang = String(options.lang || '').trim()
  const normalizedLang = rawLang.toLowerCase()
  const excludes = getEffectiveExcludes(cfg, hexo)

  if (normalizedLang && excludes.has(normalizedLang)) {
    const safeClass = sanitizeClassToken(normalizedLang)
    const classAttr = safeClass ? ` class="language-${safeClass}"` : ''
    return `<pre><code${classAttr}>${escapeHTML(code)}</code></pre>`
  }

  let source = code.replace(/\r\n/g, '\n')
  if (cfg.strip_indent) {
    source = stripIndent(source)
  }

  const linesLength = options.lines_length ?? source.split('\n').length
  const lineThreshold = Number(options.line_threshold ?? cfg.line_threshold ?? 0) || 0
  const shouldUseLineNumbers = typeof options.line_number === 'boolean' ? options.line_number : Boolean(cfg.line_number)
  const gutter = shouldUseLineNumbers && linesLength > lineThreshold
  let wrap = typeof options.wrap === 'boolean' ? options.wrap : Boolean(cfg.wrap)
  if (gutter && !wrap) wrap = true

  const firstLine = Number(options.firstLineNumber ?? options.firstLine ?? 1) || 1
  const markedSet = new Set(Array.isArray(options.mark) ? options.mark.map(Number) : [])
  const caption = options.caption || ''
  const tabReplace = cfg.tab_replace

  let rootStyle = ''
  let tokenLines = null

  if (highlighter) {
    const lightTheme = loadedThemes.has(cfg.themes.light) ? cfg.themes.light : DEFAULT_THEMES.light
    const darkTheme = loadedThemes.has(cfg.themes.dark) ? cfg.themes.dark : DEFAULT_THEMES.dark
    const canUseLang = normalizedLang && loadedLangs.has(normalizedLang)
    let shikiLang = 'text'
    if (canUseLang) {
      shikiLang = normalizedLang
    } else if (normalizedLang && normalizedLang !== 'plain' && normalizedLang !== 'plaintext' && normalizedLang !== 'text' && normalizedLang !== 'txt') {
      try {
        if (highlighter.getLoadedLanguages().includes(normalizedLang)) {
          shikiLang = normalizedLang
        }
      } catch {
        shikiLang = 'text'
      }
    }

    const result = highlighter.codeToTokens(source, {
      lang: shikiLang,
      themes: { light: lightTheme, dark: darkTheme },
      defaultColor: false
    })
    rootStyle = result.rootStyle || ''
    tokenLines = result.tokens
  }

  const linesCount = tokenLines ? tokenLines.length : source.split('\n').length
  const rawLines = tokenLines ? null : source.split('\n')
  const br = wrap ? '<br>' : '\n'

  let numbersHtml = ''
  let codeHtml = ''

  for (let i = 0; i < linesCount; i++) {
    const lineNo = firstLine + i
    numbersHtml += `<span class="line">${lineNo}</span><br>`

    let lineInner = ''
    if (tokenLines) {
      const tokens = tokenLines[i]
      for (let t = 0; t < tokens.length; t++) {
        const token = tokens[t]
        let text = token.content
        if (tabReplace && t === 0) text = replaceLeadingTabs(text, tabReplace)
        const escaped = escapeHTML(text)
        const styleStr = serializeHtmlStyle(token.htmlStyle)
        lineInner += styleStr ? `<span style="${escapeHTML(styleStr)}">${escaped}</span>` : escaped
      }
    } else {
      let text = rawLines[i]
      if (tabReplace) text = replaceLeadingTabs(text, tabReplace)
      lineInner = escapeHTML(text)
    }

    const lineClass = markedSet.has(lineNo) ? 'line marked' : 'line'
    codeHtml += `<span class="${lineClass}">${lineInner}</span>${br}`
  }

  const displayLang = rawLang || 'plain'
  const langClass = sanitizeClassToken(displayLang)
  const styleAttr = rootStyle ? ` style="${escapeHTML(rootStyle)}"` : ''

  if (!wrap) {
    const codeCaption = caption ? `<div class="caption">${caption}</div>` : ''
    const langCodeClass = langClass ? ` class="language-${langClass}"` : ''
    const trimmedCode = codeHtml.endsWith('\n') ? codeHtml.slice(0, -1) : codeHtml
    return `<pre class="shiki"${styleAttr}>${codeCaption}<code${langCodeClass}>${trimmedCode}</code></pre>`
  }

  const figureClasses = langClass && langClass !== 'shiki' ? `highlight shiki ${langClass}` : 'highlight shiki'
  const codeCaption = caption ? `<figcaption>${caption}</figcaption>` : ''
  let html = `<figure class="${figureClasses}" data-lang="${escapeHTML(displayLang)}"${styleAttr}>`
  html += codeCaption
  html += '<table><tr>'
  if (gutter) {
    html += `<td class="gutter"><pre>${numbersHtml}</pre></td>`
  }
  html += `<td class="code"><pre>${codeHtml}</pre></td>`
  html += '</tr></table></figure>'
  return html
}

const disposeShiki = () => {
  if (highlighter) {
    try {
      highlighter.dispose()
    } catch {
      // 忽略清理阶段的异常。
    }
    highlighter = null
  }
  loadedThemes.clear()
  loadedLangs.clear()
  warnedKeys.clear()
}

module.exports = {
  DEFAULT_THEMES,
  resolveShikiConfig,
  extractCodeLanguages,
  resolveLangName,
  ensureShikiLoaded,
  highlightShiki,
  disposeShiki
}
