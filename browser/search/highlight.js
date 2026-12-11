// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import { escapeHtml } from '../shared/html.js'

const BOUNDARY_RE = /[\s，。！？；：、,.!?;:]/

export const findMatches = (terms, text) => {
  if (!text || !terms?.length) return []
  const lowerText = text.toLowerCase()
  const uniqueTerms = [...new Set(terms.map(t => String(t ?? '').trim().toLowerCase()).filter(Boolean))]
  const matches = []

  for (const term of uniqueTerms) {
    let fromIndex = 0
    let pos
    while ((pos = lowerText.indexOf(term, fromIndex)) > -1) {
      matches.push({ position: pos, length: term.length, term })
      fromIndex = pos + term.length
    }
  }

  matches.sort((a, b) => {
    if (a.position !== b.position) return a.position - b.position
    return b.length - a.length
  })

  return matches
}

const snapStart = (text, rawStart, firstPos) => {
  if (rawStart <= 0) return 0
  const minPos = Math.max(0, rawStart - 12)
  const maxPos = Math.min(firstPos, rawStart + 8)
  for (let i = rawStart; i >= minPos; i--) {
    if (BOUNDARY_RE.test(text[i - 1])) return i
  }
  for (let i = rawStart; i <= maxPos; i++) {
    if (BOUNDARY_RE.test(text[i - 1])) return i
  }
  return rawStart
}

const snapEnd = (text, rawEnd, minEnd) => {
  if (rawEnd >= text.length) return text.length
  const minPos = Math.max(minEnd, rawEnd - 8)
  const maxPos = Math.min(text.length, rawEnd + 16)
  for (let i = rawEnd; i <= maxPos; i++) {
    if (BOUNDARY_RE.test(text[i])) return i
  }
  for (let i = rawEnd; i >= minPos; i--) {
    if (BOUNDARY_RE.test(text[i])) return i
  }
  return rawEnd
}

export const mergeMatchesIntoSlices = (text, matches, { maxLength = 120, preContext = 24, topN = 1 } = {}) => {
  if (!text || !matches?.length) return []
  const slices = []
  let cursor = 0

  while (cursor < matches.length) {
    const first = matches[cursor]
    const firstEnd = first.position + first.length
    const rawStart = Math.max(0, first.position - preContext)
    const rawEnd = Math.min(text.length, rawStart + maxLength)
    const start = snapStart(text, rawStart, first.position)
    const end = snapEnd(text, Math.max(rawEnd, firstEnd), firstEnd)

    const hits = []
    const uniqueTerms = new Set()
    let lastHitEnd = start

    while (cursor < matches.length) {
      const m = matches[cursor]
      if (m.position + m.length > end) break
      if (m.position >= lastHitEnd) {
        hits.push({ position: m.position, length: m.length })
        uniqueTerms.add(m.term)
        lastHitEnd = m.position + m.length
      }
      cursor++
    }

    if (hits.length) {
      slices.push({
        start,
        end,
        hits,
        termCount: uniqueTerms.size,
        hasMoreBefore: start > 0,
        hasMoreAfter: end < text.length
      })
    } else {
      cursor++
    }
  }

  slices.sort((a, b) => {
    if (a.termCount !== b.termCount) return b.termCount - a.termCount
    if (a.hits.length !== b.hits.length) return b.hits.length - a.hits.length
    return a.start - b.start
  })

  if (topN >= 0) return slices.slice(0, topN)
  return slices
}

export const highlightTextHtml = (text, slice) => {
  if (!slice) return escapeHtml(text)
  const parts = []
  let cursor = slice.start

  for (const { position, length } of slice.hits) {
    if (position > cursor) parts.push(escapeHtml(text.slice(cursor, position)))
    parts.push(`<mark class="search-keyword">${escapeHtml(text.slice(position, position + length))}</mark>`)
    cursor = position + length
  }
  if (cursor < slice.end) parts.push(escapeHtml(text.slice(cursor, slice.end)))

  const pre = slice.hasMoreBefore ? '...' : ''
  const post = slice.hasMoreAfter ? '...' : ''
  return `${pre}${parts.join('')}${post}`
}

export const highlightInlineText = (text, terms) => {
  const value = String(text ?? '')
  if (!value) return { html: '', matched: false, hitCount: 0 }
  if (!terms?.length) return { html: escapeHtml(value), matched: false, hitCount: 0 }
  const matches = findMatches(terms, value)
  if (!matches.length) return { html: escapeHtml(value), matched: false, hitCount: 0 }
  const hits = []
  for (const m of matches) {
    if (!hits.length || m.position >= hits[hits.length - 1].position + hits[hits.length - 1].length) {
      hits.push({ position: m.position, length: m.length })
    }
  }
  return {
    html: highlightTextHtml(value, {
      start: 0,
      end: value.length,
      hits,
      hasMoreBefore: false,
      hasMoreAfter: false
    }),
    matched: hits.length > 0,
    hitCount: hits.length
  }
}

export const matchSections = (sections, terms, baseUrl, { limit = 3 } = {}) => {
  if (!Array.isArray(sections) || !sections.length || !terms?.length || limit <= 0) return []
  const scored = []
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i]
    if (!sec || !sec.id || !sec.title) continue
    const { html, matched, hitCount } = highlightInlineText(sec.title, terms)
    if (!matched) continue
    let href = ''
    try {
      const u = new URL(baseUrl)
      u.hash = sec.id
      href = u.href
    } catch {
      continue
    }
    scored.push({ href, titleHtml: html, score: hitCount, order: i })
  }
  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.order - b.order))
  return scored.slice(0, limit).map(({ href, titleHtml }) => ({ href, titleHtml }))
}

export const collectFacets = docs => {
  const catCounts = new Map()
  const tagCounts = new Map()
  for (const doc of docs || []) {
    for (const cat of doc.categories || []) {
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1)
    }
    for (const tag of doc.tags || []) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1)
    }
  }
  const byFreq = (a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0]))
  return {
    categories: [...catCounts.entries()].sort(byFreq).map(([name]) => name),
    tags: [...tagCounts.entries()].sort(byFreq).map(([name]) => name)
  }
}

const highlightTextNode = (node, hits) => {
  const val = node.nodeValue
  let cursor = 0
  const fragment = document.createDocumentFragment()

  for (const { position, length } of hits) {
    if (position > cursor) {
      fragment.appendChild(document.createTextNode(val.slice(cursor, position)))
    }
    const mark = document.createElement('mark')
    mark.className = 'search-keyword'
    mark.appendChild(document.createTextNode(val.slice(position, position + length)))
    fragment.appendChild(mark)
    cursor = position + length
  }

  if (cursor < val.length) {
    fragment.appendChild(document.createTextNode(val.slice(cursor)))
  }

  node.parentNode.replaceChild(fragment, node)
}

const HIGHLIGHT_EXCLUDE_SELECTOR = 'button, select, textarea, script, style, [hidden], svg, math, .katex, mjx-container, .mermaid, .mermaid-wrap, .language-mermaid, .gallery-items, .gutter, .line-numbers-rows, .echarts-container, .chartjs-container, .post-notice, .copy-button, .code-expand-btn, .highlight-tools, .header-anchor, .headerlink, mark.search-keyword'

export const highlightSearchWords = body => {
  if (!body) return
  const params = new URL(location.href).searchParams.getAll('highlight')
  const keywords = params
    .flatMap(value => value.split(/\s+/))
    .map(word => word.trim())
    .filter(Boolean)
  if (!keywords.length) return

  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, null)
  const nodes = []
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement
    if (parent && !parent.closest(HIGHLIGHT_EXCLUDE_SELECTOR)) {
      nodes.push(walker.currentNode)
    }
  }

  for (const node of nodes) {
    const matches = findMatches(keywords, node.nodeValue)
    if (!matches.length) continue
    const hits = []
    let lastEnd = 0
    for (const m of matches) {
      if (m.position >= lastEnd) {
        hits.push({ position: m.position, length: m.length })
        lastEnd = m.position + m.length
      }
    }
    if (hits.length) highlightTextNode(node, hits)
  }

  if (!location.hash) {
    const firstMark = body.querySelector('mark.search-keyword')
    if (firstMark) {
      const rect = firstMark.getBoundingClientRect()
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        firstMark.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })
      }
    }
  }
}
