// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { Parser } = require('htmlparser2')
const { escapeHTML } = require('hexo-util')
const escapeAttribute = value => escapeHTML(value).replace(/&#x2F;/g, '/')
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
  const attribute = `${name}="${escapeAttribute(value)}"`
  const found = findAttributeRange(tag, name)
  if (found) return tag.slice(0, found.start) + attribute + tag.slice(found.end)
  return tag.replace(/\s*(\/?)>$/, (_, slash) => ` ${attribute}${slash}>`)
}
const removeAttribute = (tag, name) => {
  const found = findAttributeRange(tag, name)
  if (!found) return tag
  return tag.slice(0, found.wsStart) + tag.slice(found.end)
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
const rewriteImages = (html, { native = true, root = '/', placeholder = '' } = {}) => {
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
      if (name === 'img' && (attrs.src || attrs.srcset) && !('data-lazy-src' in attrs)) {
        const eager = attrs.loading === 'eager' || attrs.fetchpriority === 'high' || (attrs.class || '').split(/\s+/).includes('no-lazyload')
        if (native || eager) {
          if (!('loading' in attrs)) tag = setAttribute(tag, 'loading', eager ? 'eager' : 'lazy')
          if (!('decoding' in attrs)) tag = setAttribute(tag, 'decoding', 'async')
        } else {
          if (attrs.src) {
            tag = setAttribute(tag, 'data-lazy-src', attrs.src)
            tag = setAttribute(tag, 'src', placeholder || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7')
          }
          if (attrs.srcset && !('data-lazy-srcset' in attrs)) {
            tag = setAttribute(tag, 'data-lazy-srcset', attrs.srcset)
            tag = removeAttribute(tag, 'srcset')
          }
        }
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
module.exports = { rewriteImages }
