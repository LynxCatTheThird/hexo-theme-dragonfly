// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源、原作者署名与第三方许可见 NOTICE。
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { Parser } = require('htmlparser2')

const STYLE_BY_PREFIX = {
  fas: 'solid',
  'fa-solid': 'solid',
  far: 'regular',
  'fa-regular': 'regular',
  fab: 'brands',
  'fa-brands': 'brands'
}

const STYLE_PRIORITY = ['solid', 'regular', 'brands']

// Font Awesome 常见修饰类，解析图标名时需跳过。
const FA_MODIFIER_CLASSES = new Set([
  'fa', 'fas', 'far', 'fab', 'fal', 'fat', 'fad', 'fass', 'fasr', 'fasl', 'fast',
  'fa-solid', 'fa-regular', 'fa-brands', 'fa-light', 'fa-thin', 'fa-duotone', 'fa-sharp',
  'fa-classic', 'fa-fw', 'fa-ul', 'fa-li', 'fa-border', 'fa-pull-left', 'fa-pull-right',
  'fa-spin', 'fa-spin-reverse', 'fa-spin-pulse', 'fa-pulse', 'fa-beat', 'fa-beat-fade',
  'fa-bounce', 'fa-fade', 'fa-flip', 'fa-shake', 'fa-inverse', 'fa-stack', 'fa-stack-1x',
  'fa-stack-2x', 'fa-flip-horizontal', 'fa-flip-vertical', 'fa-flip-both',
  'fa-rotate-90', 'fa-rotate-180', 'fa-rotate-270', 'fa-rotate-by',
  'fa-2xs', 'fa-xs', 'fa-sm', 'fa-lg', 'fa-xl', 'fa-2xl',
  'fa-1x', 'fa-2x', 'fa-3x', 'fa-4x', 'fa-5x', 'fa-6x', 'fa-7x', 'fa-8x', 'fa-9x', 'fa-10x',
  'fa-swap-opacity'
])

const SKIP_TAGS = new Set(['script', 'style', 'pre', 'code', 'textarea', 'template', 'svg'])
const ICON_TAG_NAMES = new Set(['i', 'span'])

let cachedIndex = null
const svgCache = new Map()

function resolveFaPackageDir () {
  const pkgPath = require.resolve('@fortawesome/fontawesome-free/package.json')
  return path.dirname(pkgPath)
}

function parseShimsYaml (raw) {
  const result = new Map()
  let currentKey = null
  let currentEntry = null
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, '')
    if (!line.trim() || line.trim().startsWith('#')) continue
    const top = line.match(/^([A-Za-z0-9_-]+):\s*$/)
    if (top) {
      currentKey = top[1]
      currentEntry = {}
      result.set(currentKey, currentEntry)
      continue
    }
    const child = line.match(/^\s+(prefix|name):\s*['"]?([A-Za-z0-9_-]+)['"]?\s*$/)
    if (child && currentEntry) {
      currentEntry[child[1]] = child[2]
    }
  }
  return result
}

function getIndex () {
  if (cachedIndex) return cachedIndex
  const pkgDir = resolveFaPackageDir()
  const familiesPath = path.join(pkgDir, 'metadata/icon-families.json')
  const shimsPath = path.join(pkgDir, 'metadata/shims.yml')

  const rawFamilies = JSON.parse(fs.readFileSync(familiesPath, 'utf8'))
  const byName = new Map()
  const byUnicode = new Map()

  const registerUnicode = (code, record, isPrimary) => {
    if (!code) return
    const key = String(code).toLowerCase().replace(/^0+/, '') || '0'
    if (!byUnicode.has(key) || isPrimary) {
      byUnicode.set(key, record)
    }
  }

  for (const [canonical, entry] of Object.entries(rawFamilies)) {
    const freeList = entry?.familyStylesByLicense?.free
    if (!Array.isArray(freeList) || !freeList.length) continue
    const styles = new Set()
    for (const item of freeList) {
      if (item?.family === 'classic' && (item.style === 'solid' || item.style === 'regular' || item.style === 'brands')) {
        styles.add(item.style)
      }
    }
    if (!styles.size) continue

    const record = { canonical, styles }
    byName.set(canonical, record)
    if (Array.isArray(entry.aliases?.names)) {
      for (const alias of entry.aliases.names) {
        if (alias && !byName.has(alias)) byName.set(alias, record)
      }
    }

    registerUnicode(entry.unicode, record, true)
    const primary = entry.aliases?.unicodes?.primary
    if (Array.isArray(primary)) {
      for (const code of primary) registerUnicode(code, record, false)
    }
    const composite = entry.aliases?.unicodes?.composite
    if (Array.isArray(composite)) {
      for (const code of composite) registerUnicode(code, record, false)
    }
  }

  let shims = new Map()
  try {
    shims = parseShimsYaml(fs.readFileSync(shimsPath, 'utf8'))
  } catch {}

  cachedIndex = { pkgDir, byName, byUnicode, shims }
  return cachedIndex
}

function readSvgAsset (style, canonical) {
  const key = `${style}/${canonical}`
  if (svgCache.has(key)) return svgCache.get(key)
  const { pkgDir } = getIndex()
  const file = path.join(pkgDir, 'svgs', style, `${canonical}.svg`)
  let parsed = null
  try {
    const raw = fs.readFileSync(file, 'utf8')
    const viewBoxMatch = raw.match(/viewBox="([^"]+)"/)
    const pathMatch = raw.match(/<path\b[^>]*\bd="([^"]+)"/)
    if (viewBoxMatch && pathMatch) {
      parsed = {
        style,
        name: canonical,
        viewBox: viewBoxMatch[1],
        d: pathMatch[1]
      }
    }
  } catch {}
  svgCache.set(key, parsed)
  return parsed
}

function pickStyle (record, requestedStyle) {
  if (requestedStyle && record.styles.has(requestedStyle)) return requestedStyle
  for (const fallback of STYLE_PRIORITY) {
    if (record.styles.has(fallback)) return fallback
  }
  return null
}

/**
 * 根据 Font Awesome 类名字符串或数组解析对应的免费图标 SVG 元数据。
 * 兼容 FA 4/5/6/7 的类前缀（fas/far/fab/fa-solid/fa-regular/fa-brands/fa）与历史别名。
 */
function resolveFaIcon (classInput) {
  const tokens = Array.isArray(classInput)
    ? classInput.filter(Boolean)
    : String(classInput || '').trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return null

  let requestedStyle = null
  let hasFaPrefix = false
  let rawIconName = null

  for (const token of tokens) {
    if (token === 'fa') {
      hasFaPrefix = true
      continue
    }
    if (token in STYLE_BY_PREFIX) {
      requestedStyle = STYLE_BY_PREFIX[token]
      hasFaPrefix = true
      continue
    }
    if (token.startsWith('fa-') && !FA_MODIFIER_CLASSES.has(token)) {
      rawIconName = token.slice(3)
    }
  }

  if (!hasFaPrefix || !rawIconName) return null

  const { byName, shims } = getIndex()
  let record = byName.get(rawIconName)
  let effectiveStyle = requestedStyle

  if (!record || (!effectiveStyle && shims.has(rawIconName))) {
    const shim = shims.get(rawIconName)
    if (shim) {
      if (!effectiveStyle && shim.prefix && STYLE_BY_PREFIX[shim.prefix]) {
        effectiveStyle = STYLE_BY_PREFIX[shim.prefix]
      }
      if (shim.name && byName.has(shim.name)) {
        record = byName.get(shim.name)
      }
    }
  }

  if (!record) return null
  const style = pickStyle(record, effectiveStyle)
  if (!style) return null
  return readSvgAsset(style, record.canonical)
}

/**
 * 根据 CSS Unicode 转义（如 '\f0c4'、'f101'、'0xf1f9'）解析对应的 Font Awesome 图标。
 */
function resolveFaUnicode (rawCode, preferredStyle = 'solid') {
  if (rawCode === null || rawCode === undefined) return null
  const text = String(rawCode).trim().replace(/^['"]|['"]$/g, '')
  const match = text.match(/^(?:\\|0x|\\u)?([0-9a-f]{2,6})$/i)
  if (!match) return null
  const hex = match[1].toLowerCase().replace(/^0+/, '') || '0'
  const { byUnicode } = getIndex()
  const record = byUnicode.get(hex)
  if (!record) return null
  const style = pickStyle(record, preferredStyle)
  if (!style) return null
  return readSvgAsset(style, record.canonical)
}

function renderInlineSvg (icon) {
  return `<svg aria-hidden="true" viewBox="${icon.viewBox}"><path fill="currentColor" d="${icon.d}"/></svg>`
}

function toMaskDataUri (icon) {
  if (!icon) return null
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icon.viewBox}"><path fill="#000" d="${icon.d}"/></svg>`
  // 仅编码 data URI 中必须转义的字符，保持 CSS 体积最小且跨浏览器稳定。
  const encoded = svg
    .replace(/%/g, '%25')
    .replace(/#/g, '%23')
    .replace(/"/g, "'")
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
  return `url("data:image/svg+xml,${encoded}")`
}

function injectClassIntoOpenTag (openTag, extraClass) {
  return openTag.replace(/\bclass=(?:"([^"]*)"|'([^']*)')/i, (match, doubleVal, singleVal) => {
    const quote = doubleVal !== undefined ? '"' : "'"
    const value = doubleVal !== undefined ? doubleVal : singleVal
    if (value.split(/\s+/).includes(extraClass)) return match
    return `class=${quote}${value ? value + ' ' : ''}${extraClass}${quote}`
  })
}

/**
 * 将 HTML 中空的 Font Awesome 图标标签（<i class="fas fa-..."></i>）原地补入内联 SVG 与 df-svg-icon 类。
 * 保留原始 <i> 标签与全部属性/事件委托目标，跳过 <script>/<style>/<pre>/<code>/<textarea>/<template>/<svg>，
 * 且对已包含 df-svg-icon 或非空内容的标签保持幂等。
 */
function transformIconsHtml (html) {
  if (typeof html !== 'string' || !html) return html
  if (!html.includes('fa-')) return html

  const patches = []
  let skipDepth = 0
  let pending = null

  const parser = new Parser({
    onopentag (name, attribs) {
      const lower = name.toLowerCase()
      if (skipDepth > 0) {
        if (SKIP_TAGS.has(lower)) skipDepth++
        return
      }
      if (SKIP_TAGS.has(lower)) {
        skipDepth = 1
        pending = null
        return
      }
      if (pending) {
        // 内部存在子元素（如已注入 <svg> 或用户嵌套内容），放弃该图标标签。
        pending.hasContent = true
      }
      if (ICON_TAG_NAMES.has(lower) && attribs.class) {
        const classes = attribs.class.trim().split(/\s+/)
        if (!classes.includes('df-svg-icon')) {
          const icon = resolveFaIcon(classes)
          if (icon) {
            pending = {
              tag: lower,
              openStart: parser.startIndex,
              openEnd: parser.endIndex + 1,
              icon,
              hasContent: false
            }
          }
        }
      }
    },
    ontext (text) {
      if (pending && text.trim() !== '') {
        pending.hasContent = true
      }
    },
    onclosetag (name) {
      const lower = name.toLowerCase()
      if (skipDepth > 0) {
        if (SKIP_TAGS.has(lower)) skipDepth--
        return
      }
      if (pending && pending.tag === lower) {
        if (!pending.hasContent) {
          const closeStart = parser.startIndex
          const openTag = html.slice(pending.openStart, pending.openEnd)
          // 排除自闭合标签异常或起始标签不完整的情况。
          if (closeStart >= pending.openEnd && !openTag.endsWith('/>')) {
            patches.push({
              start: pending.openStart,
              end: closeStart,
              replacement: injectClassIntoOpenTag(openTag, 'df-svg-icon') + renderInlineSvg(pending.icon)
            })
          }
        }
        pending = null
      }
    }
  }, { decodeEntities: false })

  parser.write(html)
  parser.end()

  if (!patches.length) return html

  let out = ''
  let cursor = 0
  for (const patch of patches) {
    out += html.slice(cursor, patch.start) + patch.replacement
    cursor = patch.end
  }
  out += html.slice(cursor)
  return out
}

const INLINE_ICON_SVG_RE = /<svg aria-hidden="true" viewBox="([^"]+)"><path fill="currentColor" d="([^"]+)"\s*\/?><\/svg>/g
const BODY_WRAP_OPEN_RE = /<div\b[^>]*\bid=["']body-wrap["'][^>]*>/i

/**
 * 将 #body-wrap 内出现次数 >= 2 的内联图标 SVG 折叠为页内 <symbol>/<use> 精灵图。
 * 仅作用于 Swup 整体替换的 #body-wrap 容器内部，持久化侧栏/右下角按钮保持独立 <path>，
 * 避免切页后跨容器引用失效；同时对已含 df-icon-sprite 的 HTML 保持幂等。
 */
function deduplicateBodyWrapSvgs (html) {
  if (typeof html !== 'string' || !html) return html
  if (!html.includes('id="body-wrap"') && !html.includes("id='body-wrap'")) return html
  if (html.includes('class="df-icon-sprite"')) return html

  const openMatch = BODY_WRAP_OPEN_RE.exec(html)
  if (!openMatch) return html
  const contentStart = openMatch.index + openMatch[0].length

  // 扫描平衡的 <div>...</div> 找到 #body-wrap 精确闭合边界。
  const divTokenRe = /<(\/)?div\b[^>]*>/gi
  divTokenRe.lastIndex = contentStart
  let depth = 1
  let contentEnd = -1
  let tok
  while ((tok = divTokenRe.exec(html)) !== null) {
    if (tok[1]) {
      depth--
      if (depth === 0) {
        contentEnd = tok.index
        break
      }
    } else if (!tok[0].endsWith('/>')) {
      depth++
    }
  }
  if (contentEnd === -1) return html

  const inner = html.slice(contentStart, contentEnd)
  const counts = new Map()
  let m
  INLINE_ICON_SVG_RE.lastIndex = 0
  while ((m = INLINE_ICON_SVG_RE.exec(inner)) !== null) {
    const key = `${m[1]}\0${m[2]}`
    counts.set(key, (counts.get(key) || 0) + 1)
  }

  const symbolIds = new Map()
  const symbols = []
  let seq = 0
  for (const [key, count] of counts.entries()) {
    if (count < 2) continue
    const [viewBox, d] = key.split('\0')
    const id = `df-is-${seq++}`
    symbolIds.set(key, id)
    symbols.push(`<symbol id="${id}" viewBox="${viewBox}"><path fill="currentColor" d="${d}"/></symbol>`)
  }
  if (!symbols.length) return html

  const dedupedInner = inner.replace(INLINE_ICON_SVG_RE, (full, viewBox, d) => {
    const id = symbolIds.get(`${viewBox}\0${d}`)
    return id ? `<svg aria-hidden="true" viewBox="${viewBox}"><use href="#${id}"/></svg>` : full
  })
  const sprite = `<svg class="df-icon-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${symbols.join('')}</svg>`
  return html.slice(0, contentStart) + sprite + dedupedInner + html.slice(contentEnd)
}

module.exports = {
  deduplicateBodyWrapSvgs,
  renderInlineSvg,
  resolveFaIcon,
  resolveFaUnicode,
  toMaskDataUri,
  transformIconsHtml
}
