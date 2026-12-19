// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const fs = require('node:fs')
const path = require('node:path')
const { Parser } = require('htmlparser2')
const { escapeHTML } = require('hexo-util')

const escapeAttribute = value => escapeHTML(value).replace(/&#x2F;/g, '/')
const dimensionCache = new Map()

const parseNumericDimension = raw => {
  if (!raw) return 0
  const match = String(raw).trim().match(/^(\d+(?:\.\d+)?)(?:px)?$/i)
  if (!match) return 0
  const num = Math.round(Number(match[1]))
  return num > 0 && num <= 65536 ? num : 0
}

const parseSvgDimensions = text => {
  const tagMatch = text.match(/<svg\b([^>]*)>/i)
  if (!tagMatch) return null
  const attrs = tagMatch[1]
  const widthMatch = attrs.match(/\bwidth\s*=\s*["']([^"']+)["']/i)
  const heightMatch = attrs.match(/\bheight\s*=\s*["']([^"']+)["']/i)
  const width = parseNumericDimension(widthMatch?.[1])
  const height = parseNumericDimension(heightMatch?.[1])
  if (width && height) return { width, height }
  const viewBoxMatch = attrs.match(/\bviewBox\s*=\s*["']([^"']+)["']/i)
  if (viewBoxMatch) {
    const parts = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      const vw = Math.round(parts[2])
      const vh = Math.round(parts[3])
      if (vw > 0 && vh > 0 && vw <= 65536 && vh <= 65536) return { width: vw, height: vh }
    }
  }
  return null
}

const parseImageBuffer = buf => {
  if (!buf || buf.length < 10) return null

  // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 &&
    buf[12] === 0x49 && buf[13] === 0x48 && buf[14] === 0x44 && buf[15] === 0x52) {
    const width = buf.readUInt32BE(16)
    const height = buf.readUInt32BE(20)
    if (width > 0 && height > 0 && width <= 65536 && height <= 65536) return { width, height }
    return null
  }

  // GIF: GIF87a / GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    const width = buf.readUInt16LE(6)
    const height = buf.readUInt16LE(8)
    if (width > 0 && height > 0) return { width, height }
    return null
  }

  // WebP: RIFF....WEBP
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16)
    if (chunk === 'VP8X') {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16))
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
      if (width > 0 && height > 0 && width <= 65536 && height <= 65536) return { width, height }
    } else if (chunk === 'VP8L' && buf.length >= 25 && buf[20] === 0x2F) {
      const bits = buf.readUInt32LE(21)
      const width = 1 + (bits & 0x3FFF)
      const height = 1 + ((bits >> 14) & 0x3FFF)
      if (width > 0 && height > 0 && width <= 65536 && height <= 65536) return { width, height }
    } else if (chunk === 'VP8 ' && buf[23] === 0x9D && buf[24] === 0x01 && buf[25] === 0x2A) {
      const width = buf.readUInt16LE(26) & 0x3FFF
      const height = buf.readUInt16LE(28) & 0x3FFF
      if (width > 0 && height > 0 && width <= 65536 && height <= 65536) return { width, height }
    }
    return null
  }

  // JPEG: FF D8 ... SOF0..SOF15
  if (buf[0] === 0xFF && buf[1] === 0xD8) {
    let offset = 2
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xFF) { offset++; continue }
      while (offset < buf.length && buf[offset] === 0xFF) offset++
      if (offset >= buf.length) break
      const marker = buf[offset++]
      if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue
      if (offset + 2 > buf.length) break
      const segLen = buf.readUInt16BE(offset)
      if (segLen < 2 || offset + segLen > buf.length) break
      const isSof = (marker >= 0xC0 && marker <= 0xC3) ||
        (marker >= 0xC5 && marker <= 0xC7) ||
        (marker >= 0xC9 && marker <= 0xCB) ||
        (marker >= 0xCD && marker <= 0xCF)
      if (isSof && segLen >= 7) {
        const height = buf.readUInt16BE(offset + 3)
        const width = buf.readUInt16BE(offset + 5)
        if (width > 0 && height > 0 && width <= 65536 && height <= 65536) return { width, height }
        return null
      }
      offset += segLen
    }
    return null
  }

  return null
}

const probeImageDimensions = filePath => {
  if (!filePath) return null
  try {
    const stat = fs.statSync(filePath)
    if (!stat.isFile() || stat.size === 0) return null
    const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`
    if (dimensionCache.has(cacheKey)) return dimensionCache.get(cacheKey)

    const ext = path.extname(filePath).toLowerCase()
    const readSize = ext === '.svg' ? Math.min(stat.size, 4096) : Math.min(stat.size, 65536)
    const fd = fs.openSync(filePath, 'r')
    let result = null
    try {
      const buf = Buffer.allocUnsafe(readSize)
      const bytesRead = fs.readSync(fd, buf, 0, readSize, 0)
      const slice = buf.subarray(0, bytesRead)
      result = ext === '.svg'
        ? parseSvgDimensions(slice.toString('utf8'))
        : parseImageBuffer(slice)
    } finally {
      fs.closeSync(fd)
    }
    dimensionCache.set(cacheKey, result)
    return result
  } catch {
    return null
  }
}

const resolveLocalImageDimensions = (src, root, assetRoots) => {
  if (!src || !Array.isArray(assetRoots) || !assetRoots.length) return null
  const trimmed = String(src).trim()
  if (!trimmed || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(trimmed)) return null
  const cleanUrl = trimmed.split(/[?#]/)[0]
  if (!cleanUrl.startsWith('/')) return null

  let rel = cleanUrl
  if (root && root !== '/' && rel.startsWith(root)) {
    rel = rel.slice(root.length)
  }
  rel = rel.replace(/^\/+/, '')
  if (!rel) return null
  try {
    rel = decodeURIComponent(rel)
  } catch {
    return null
  }

  for (const baseDir of assetRoots) {
    if (!baseDir) continue
    const resolvedBase = path.resolve(baseDir)
    const candidate = path.resolve(resolvedBase, rel)
    if (candidate !== resolvedBase && !candidate.startsWith(resolvedBase + path.sep)) continue
    const dims = probeImageDimensions(candidate)
    if (dims) return dims
  }
  return null
}

const findAttributeRange = (tag, targetName) => {
  const lowerTarget = targetName.toLowerCase()
  const head = tag.match(/^<[A-Za-z][^\s/>]*/)
  if (!head) return null
  let pos = head[0].length
  const len = tag.length
  while (pos < len) {
    const wsStart = pos
    while (pos < len && /\s/.test(tag[pos])) pos++
    if (pos >= len || tag[pos] === '>' || (tag[pos] === '/' && tag[pos + 1] === '>')) break
    const nameStart = pos
    while (pos < len && !/[\s=/>]/.test(tag[pos])) pos++
    const attrName = tag.slice(nameStart, pos)
    let attrEnd = pos
    while (pos < len && /\s/.test(tag[pos])) pos++
    if (tag[pos] === '=') {
      pos++
      while (pos < len && /\s/.test(tag[pos])) pos++
      const quote = tag[pos]
      if (quote === '"' || quote === "'") {
        pos++
        const close = tag.indexOf(quote, pos)
        pos = close === -1 ? len : close + 1
      } else {
        while (pos < len && !/[\s>]/.test(tag[pos])) pos++
      }
      attrEnd = pos
    }
    if (attrName.toLowerCase() === lowerTarget) return { wsStart, start: nameStart, end: attrEnd }
  }
  return null
}

const setAttribute = (tag, name, value) => {
  const attribute = `${name}="${escapeAttribute(String(value))}"`
  const found = findAttributeRange(tag, name)
  if (found) return tag.slice(0, found.start) + attribute + tag.slice(found.end)
  return tag.replace(/\s*(\/?)>$/, (_, slash) => ` ${attribute}${slash}>`)
}

const rootURL = (url, root) => url.startsWith('/') && !url.startsWith('//') && root !== '/' && !url.startsWith(root) ? root + url.slice(1) : url

const srcsetURL = (source, root) => {
  // data URL 也可包含逗号，先读取完整候选地址，再处理描述符。
  const changes = []
  let pos = 0
  while (pos < source.length) {
    while (/[\s,]/.test(source[pos] || '') && pos < source.length) pos++
    const start = pos
    while (pos < source.length && !/\s/.test(source[pos])) pos++
    const token = source.slice(start, pos), url = token.replace(/,+$/, '')
    if (url) changes.push({ start, end: start + url.length, value: rootURL(url, root) })
    if (token.endsWith(',')) continue
    while (pos < source.length && source[pos] !== ',') pos++
  }
  for (const change of changes.reverse()) source = source.slice(0, change.start) + change.value + source.slice(change.end)
  return source
}

const rewriteImages = (html, { root = '/', assetRoots = [] } = {}) => {
  const stack = [], changes = []
  const ignored = new Set(['script', 'style', 'textarea', 'pre', 'code', 'template'])
  const parser = new Parser({
    onopentag (name, attrs) {
      const parent = stack[stack.length - 1]
      const blocked = parent?.blocked || ignored.has(name) || (attrs.class || '').split(/\s+/).includes('gallery-container')
      stack.push({ name, blocked })
      if (blocked || (name !== 'img' && !(name === 'source' && parent?.name === 'picture'))) return
      let tag = html.slice(parser.startIndex, parser.endIndex + 1)
      for (const attr of ['src', 'srcset']) {
        if (!attrs[attr]) continue
        const value = attr === 'src' ? rootURL(attrs[attr], root) : srcsetURL(attrs[attr], root)
        if (value !== attrs[attr]) tag = setAttribute(tag, attr, value)
        attrs[attr] = value
      }
      if (name === 'img' && (attrs.src || attrs.srcset)) {
        // 本地静态图片未手写宽高时自动补齐 width/height，降低 CLS 布局抖动。
        if (attrs.src && !('width' in attrs) && !('height' in attrs) && assetRoots.length) {
          const dims = resolveLocalImageDimensions(attrs.src, root, assetRoots)
          if (dims) {
            tag = setAttribute(tag, 'width', dims.width)
            tag = setAttribute(tag, 'height', dims.height)
          }
        }
        const eager = attrs.loading === 'eager' || attrs.fetchpriority === 'high' || (attrs.class || '').split(/\s+/).includes('no-lazyload')
        if (!('loading' in attrs)) tag = setAttribute(tag, 'loading', eager ? 'eager' : 'lazy')
        if (!('decoding' in attrs)) tag = setAttribute(tag, 'decoding', 'async')
      }
      changes.push({ start: parser.startIndex, end: parser.endIndex + 1, value: tag })
    },
    onclosetag () { stack.pop() }
  }, { decodeEntities: true })
  parser.end(html)
  // 从后向前替换标签，保持解析器记录的原始偏移有效。
  for (const change of changes.reverse()) html = html.slice(0, change.start) + change.value + html.slice(change.end)
  return html
}

module.exports = {
  rewriteImages,
  probeImageDimensions,
  parseImageBuffer,
  parseSvgDimensions
}
