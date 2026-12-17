// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const path = require('node:path')
const esbuild = require('esbuild')

const CSS_TARGETS = ['chrome109', 'firefox115', 'safari16']
const MAX_CACHE_ENTRIES = 512

function normalizePath (filePath) {
  return String(filePath || '').replace(/\\/g, '/').replace(/^\/+/, '')
}

function globToRegExp (pattern) {
  const normalized = normalizePath(pattern)
  let regex = '^'
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          regex += '(?:.*/)?'
          i += 2
        } else {
          regex += '.*'
          i += 1
        }
      } else {
        regex += '[^/]*'
      }
    } else if (ch === '?') {
      regex += '[^/]'
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      regex += '\\' + ch
    } else {
      regex += ch
    }
  }
  regex += '$'
  return new RegExp(regex)
}

function matchesExclude (filePath, patterns) {
  if (!Array.isArray(patterns) || !patterns.length) return false
  const normalized = normalizePath(filePath)
  const basename = path.posix.basename(normalized)
  for (const raw of patterns) {
    if (typeof raw !== 'string') continue
    const pat = raw.trim()
    if (!pat) continue
    const re = globToRegExp(pat)
    if (re.test(normalized)) return true
    if (!pat.includes('/') && re.test(basename)) return true
  }
  return false
}

function safeJsonForScript (text) {
  return JSON.stringify(JSON.parse(text))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function createMinifier () {
  const jsCache = new Map()
  const cssCache = new Map()

  const cacheSet = (cache, key, value) => {
    if (cache.size >= MAX_CACHE_ENTRIES) cache.clear()
    cache.set(key, value)
  }

  const minifyJs = code => {
    if (typeof code !== 'string') return ''
    const trimmed = code.trim()
    if (!trimmed) return ''
    if (jsCache.has(trimmed)) return jsCache.get(trimmed)
    try {
      const result = esbuild.transformSync(trimmed, {
        loader: 'js',
        minify: true,
        target: 'es2020',
        legalComments: 'none'
      }).code.trim()
      cacheSet(jsCache, trimmed, result)
      return result
    } catch {
      return code
    }
  }

  const minifyCss = code => {
    if (typeof code !== 'string') return ''
    const trimmed = code.trim()
    if (!trimmed) return ''
    if (cssCache.has(trimmed)) return cssCache.get(trimmed)
    try {
      const result = esbuild.transformSync(trimmed, {
        loader: 'css',
        minify: true,
        target: CSS_TARGETS,
        legalComments: 'none'
      }).code.trim()
      cacheSet(cssCache, trimmed, result)
      return result
    } catch {
      return code
    }
  }

  const minifyJson = code => {
    if (typeof code !== 'string') return ''
    const trimmed = code.trim()
    if (!trimmed) return ''
    try {
      return JSON.stringify(JSON.parse(trimmed))
    } catch {
      return code
    }
  }

  const minifyHtml = html => {
    if (typeof html !== 'string' || !html) return html
    const tokens = []
    let out = html.replace(/<(script|style|pre|textarea|code)(\b[^>]*)>([\s\S]*?)<\/\1>/gi, (full, tag, attrs, inner) => {
      const lowerTag = tag.toLowerCase()
      let replaced = full

      if (lowerTag === 'script' && !/\bsrc\s*=/i.test(attrs)) {
        const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
        const type = (typeMatch ? (typeMatch[1] || typeMatch[2] || typeMatch[3] || '') : '').trim().toLowerCase()
        if (!type || type === 'text/javascript' || type === 'application/javascript' || type === 'module') {
          if (inner.trim()) {
            replaced = `<${tag}${attrs}>${minifyJs(inner)}</${tag}>`
          }
        } else if (type === 'application/ld+json' && /\n/.test(inner)) {
          try {
            replaced = `<${tag}${attrs}>${safeJsonForScript(inner)}</${tag}>`
          } catch {
            replaced = full
          }
        }
      } else if (lowerTag === 'style' && inner.trim()) {
        replaced = `<${tag}${attrs}>${minifyCss(inner)}</${tag}>`
      }

      const index = tokens.length
      tokens.push(replaced)
      return `\u0000DFMIN_${index}\u0000`
    })

    // 去除常规 HTML 注释（保留 <!-- more --> 与条件注释），仅折叠跨标签换行空白，不破坏行内元素间距。
    out = out.replace(/<!--(?!\s*more\b)(?!\[if\b)[\s\S]*?-->/gi, '')
    out = out.replace(/>\s*\n\s*</g, '><')
    out = out.trim()

    return out.replace(/\u0000DFMIN_(\d+)\u0000/g, (_, idx) => tokens[Number(idx)])
  }

  return { minifyHtml, minifyCss, minifyJs, minifyJson }
}

module.exports = {
  CSS_TARGETS,
  createMinifier,
  globToRegExp,
  matchesExclude,
  normalizePath
}
