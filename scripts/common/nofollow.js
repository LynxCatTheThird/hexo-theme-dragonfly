// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { Parser } = require('htmlparser2')
const { isExternalLink, escapeHTML } = require('hexo-util')

const IGNORED_TAGS = new Set(['script', 'style', 'textarea', 'pre', 'code', 'template'])
const NOFOLLOW_TOKENS = ['external', 'nofollow', 'noreferrer']

const findAttributeRange = (tag, targetName) => {
  const lowerTarget = targetName.toLowerCase()
  const head = tag.match(/^<[A-Za-z][^\s/>]*/)
  if (!head) return null
  let pos = head[0].length
  const len = tag.length
  while (pos < len) {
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
    if (attrName.toLowerCase() === lowerTarget) return { start: nameStart, end: attrEnd }
  }
  return null
}

const setAttribute = (tag, name, value) => {
  const attribute = `${name}="${escapeHTML(value)}"`
  const found = findAttributeRange(tag, name)
  if (found) return tag.slice(0, found.start) + attribute + tag.slice(found.end)
  return tag.replace(/\s*(\/?)>$/, (_, slash) => ` ${attribute}${slash}>`)
}

const addNofollow = (html, { siteUrl = '', exclude = null } = {}) => {
  if (!html || !siteUrl) return html
  const excludes = Array.isArray(exclude) ? exclude.filter(Boolean) : (exclude ? [exclude] : [])
  const stack = []
  const changes = []

  const parser = new Parser({
    onopentag (name, attrs) {
      const parent = stack[stack.length - 1]
      const blocked = parent?.blocked || IGNORED_TAGS.has(name)
      stack.push({ blocked })
      if (blocked || name !== 'a' || !attrs.href) return
      const href = String(attrs.href).trim()
      if (!/^(?:https?:|\/\/)/i.test(href)) return
      if (!isExternalLink(href, siteUrl, excludes)) return

      const existing = String(attrs.rel || '').split(/\s+/).filter(Boolean)
      const lowerSet = new Set(existing.map(t => t.toLowerCase()))
      let changed = false
      for (const token of NOFOLLOW_TOKENS) {
        if (!lowerSet.has(token)) {
          existing.push(token)
          lowerSet.add(token)
          changed = true
        }
      }
      if (!changed) return

      const tag = html.slice(parser.startIndex, parser.endIndex + 1)
      changes.push({
        start: parser.startIndex,
        end: parser.endIndex + 1,
        value: setAttribute(tag, 'rel', existing.join(' '))
      })
    },
    onclosetag () { stack.pop() }
  }, { decodeEntities: true })

  parser.end(html)
  for (const change of changes.reverse()) {
    html = html.slice(0, change.start) + change.value + html.slice(change.end)
  }
  return html
}

module.exports = { addNofollow }
