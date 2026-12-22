// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const SKIP_TAGS = new Set([
  'script',
  'style',
  'svg',
  'math',
  'textarea',
  'noscript',
  'template',
  'mjx-container',
  'mjx-assistive-mml'
])

const SKIP_CLASSES = new Set([
  'gutter',
  'line-numbers-rows',
  'katex',
  'katex-mathml',
  'katex-html',
  'mermaid',
  'language-mermaid',
  'mermaid-wrap',
  'mermaid-src',
  'echarts-container',
  'chartjs-container',
  'chartjs-src',
  'gallery-items',
  'post-notice',
  'header-anchor',
  'headerlink',
  'hide-button',
  'copy-button',
  'code-expand-btn',
  'df-encrypt-box'
])

const INLINE_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'del', 'dfn',
  'em', 'i', 'ins', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span',
  'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr'
])

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr'
])

const isCjkCode = c => (
  (c >= 0x4e00 && c <= 0x9fff) || // CJK 统一表意文字
  (c >= 0x3400 && c <= 0x4dbf) || // CJK 扩展 A
  (c >= 0xf900 && c <= 0xfaff) || // CJK 兼容表意文字
  (c >= 0x3040 && c <= 0x30ff) || // 日文平假名 / 片假名
  (c >= 0xac00 && c <= 0xd7af) || // 韩文音节
  (c >= 0x1100 && c <= 0x11ff) // 韩文字母
)

const isWordCharCode = c => (
  (c >= 0x30 && c <= 0x39) || // 0-9
  (c >= 0x41 && c <= 0x5a) || // A-Z
  (c >= 0x61 && c <= 0x7a) || // a-z
  (c >= 0xc0 && c <= 0x024f && c !== 0xd7 && c !== 0xf7) || // 拉丁扩展字母
  (c >= 0x0370 && c <= 0x052f) // 希腊 / 西里尔字母
)

// 词内连接符：允许 It's / well-known / C++20 / C# / Node.js / 26.15 / foo_bar 保持为一个词
const isWordJoinerCode = c => (
  c === 0x27 || // '
  c === 0x2019 || // ’
  c === 0x2d || // -
  c === 0x2b || // +
  c === 0x2e || // .
  c === 0x23 || // #
  c === 0x5f // _
)

const isAsciiSpace = c => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d || c === 0x0c

const hasSkipAttr = (src, attrStart, attrEnd) => {
  if (attrStart >= attrEnd) return false
  const attrs = src.slice(attrStart, attrEnd)
  if (/aria-hidden\s*=\s*["']?true["']?/i.test(attrs)) return true
  const clsMatch = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
  if (!clsMatch) return false
  const rawClasses = clsMatch[1] ?? clsMatch[2] ?? clsMatch[3] ?? ''
  if (!rawClasses) return false
  const parts = rawClasses.split(/\s+/)
  for (let i = 0; i < parts.length; i++) {
    if (SKIP_CLASSES.has(parts[i])) return true
  }
  return false
}

/**
 * 零分配单遍扫描 HTML，跳过代码行号、图表/公式噪音与纯标点，
 * 分别统计 CJK 字符数与非 CJK 词数。
 */
function analyzeHtmlWords (html) {
  if (!html) return { cjk: 0, words: 0, total: 0 }
  const src = String(html)
  const len = src.length
  let cjk = 0
  let words = 0
  let inWord = false
  let skipTag = ''
  let skipDepth = 0

  for (let i = 0; i < len; i++) {
    const c = src.charCodeAt(i)

    // HTML 标签与注释
    if (c === 0x3c) { // '<'
      // 跳过 <!-- ... -->
      if (src.charCodeAt(i + 1) === 0x21 && src.charCodeAt(i + 2) === 0x2d && src.charCodeAt(i + 3) === 0x2d) {
        const endComment = src.indexOf('-->', i + 4)
        if (endComment === -1) break
        i = endComment + 2
        continue
      }
      const close = src.indexOf('>', i + 1)
      if (close === -1) break

      let pos = i + 1
      while (pos < close && isAsciiSpace(src.charCodeAt(pos))) pos++
      const isClosing = src.charCodeAt(pos) === 0x2f // '/'
      if (isClosing) pos++
      const nameStart = pos
      while (pos < close) {
        const ch = src.charCodeAt(pos)
        if (isAsciiSpace(ch) || ch === 0x2f) break
        pos++
      }
      const tagName = src.slice(nameStart, pos).toLowerCase()
      const selfClosing = !isClosing && src.charCodeAt(close - 1) === 0x2f

      if (skipDepth > 0) {
        if (tagName === skipTag) {
          if (isClosing) {
            skipDepth--
            if (skipDepth === 0) skipTag = ''
          } else if (!selfClosing && !VOID_TAGS.has(tagName)) {
            skipDepth++
          }
        }
        i = close
        continue
      }

      if (!isClosing && !selfClosing && !VOID_TAGS.has(tagName)) {
        if (SKIP_TAGS.has(tagName) || hasSkipAttr(src, pos, close)) {
          skipTag = tagName
          skipDepth = 1
          inWord = false
          i = close
          continue
        }
      }

      if (!INLINE_TAGS.has(tagName)) {
        inWord = false
      }
      i = close
      continue
    }

    if (skipDepth > 0) continue

    // HTML 实体（如 &nbsp; &amp; &#39;）视为分隔，避免被拼成英文词
    if (c === 0x26) { // '&'
      const semi = src.indexOf(';', i + 1)
      if (semi !== -1 && semi - i <= 10) {
        // 撇号实体在词内保留连词（如 It&#39;s）
        const entity = src.slice(i + 1, semi)
        if (inWord && (entity === '#39' || entity === '#x27' || entity === 'apos' || entity === 'rsquo')) {
          const next = semi + 1 < len ? src.charCodeAt(semi + 1) : 0
          if (!isWordCharCode(next)) inWord = false
        } else {
          inWord = false
        }
        i = semi
        continue
      }
    }

    if (isCjkCode(c)) {
      cjk++
      inWord = false
    } else if (isWordCharCode(c)) {
      if (!inWord) {
        words++
        inWord = true
      }
    } else if (inWord && isWordJoinerCode(c)) {
      const next = i + 1 < len ? src.charCodeAt(i + 1) : 0
      if (!(isWordCharCode(next) || next === 0x2b || next === 0x23)) {
        inWord = false
      }
    } else {
      inWord = false
    }
  }

  return { cjk, words, total: cjk + words }
}

const pageCache = new WeakMap()

function getPageWordStats (page) {
  if (!page) return { cjk: 0, words: 0, total: 0 }
  const rawHtml = page.encrypt ? (page._encrypt_origin || page.origin || '') : (page.content || '')
  const cached = pageCache.get(page)
  if (cached && cached.rawHtml === rawHtml) return cached.stats
  const stats = analyzeHtmlWords(rawHtml)
  pageCache.set(page, { rawHtml, stats })
  return stats
}

function formatWordCount (num) {
  if (num >= 100000) return `${Math.round(num / 1000)}k`
  return num
}

function estimateReadingMinutes (stats, options = {}) {
  const { cn = 300, en = 200 } = options
  const minutes = Math.ceil((stats.cjk || 0) / cn + (stats.words || 0) / en)
  return minutes < 1 ? 1 : minutes
}

module.exports = {
  analyzeHtmlWords,
  getPageWordStats,
  formatWordCount,
  estimateReadingMinutes
}
