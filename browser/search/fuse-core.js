// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import Fuse from 'fuse.js'
import { escapeHtml } from '../shared/html.js'
import { findMatches, mergeMatchesIntoSlices, highlightTextHtml, highlightInlineText, matchSections, collectFacets } from './highlight.js'

const normalizeDocUrl = raw => {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  return /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/^(https?:\/\/)(.*)$/i, (_, proto, rest) => proto + rest.replace(/\/{2,}/g, '/'))
    : trimmed.replace(/\/{2,}/g, '/')
}

const normalizeSections = raw => {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(s => s && typeof s.id === 'string' && s.id.trim() && typeof s.title === 'string' && s.title.trim())
    .map(s => ({ id: s.id.trim(), title: s.title.trim() }))
}

const chunkContent = (content, chunkSize = 220, maxChunks = 60) => {
  const text = String(content || '').trim()
  if (!text) return []
  if (text.length <= chunkSize) return [text]
  const chunks = []
  const step = Math.max(80, chunkSize - 32)
  for (let i = 0; i < text.length && chunks.length < maxChunks; i += step) {
    chunks.push(text.slice(i, i + chunkSize))
  }
  return chunks
}

const parseExtendedQuery = (query, useExtended) => {
  const tokens = String(query ?? '').trim().split(/\s+/).filter(Boolean)
  if (!useExtended) {
    return { positiveQuery: tokens.join(' '), excludeTerms: [], rawTerms: tokens }
  }
  const positiveTokens = []
  const excludeTerms = []
  for (const token of tokens) {
    if (token.startsWith('!') && token.length > 1) {
      const cleaned = token.replace(/^!['^=]?/, '').replace(/\$$/, '').trim().toLowerCase()
      if (cleaned) excludeTerms.push(cleaned)
    } else {
      positiveTokens.push(token)
    }
  }
  const rawTerms = positiveTokens
    .map(token => token.replace(/^['^=]+/, '').replace(/\$$/, '').trim())
    .filter(token => token && token !== '|')
  return {
    positiveQuery: positiveTokens.join(' '),
    excludeTerms,
    rawTerms
  }
}

const containsExcluded = (doc, excludeTerms) => {
  if (!excludeTerms.length) return false
  const haystack = `${doc.title}\n${doc.categories.join(' ')}\n${doc.tags.join(' ')}\n${doc.headings}\n${doc.content}`.toLowerCase()
  return excludeTerms.some(term => haystack.includes(term))
}

export const createFuseIndex = (docs = [], {
  threshold = 0.35,
  minMatchCharLength = 1,
  useExtendedSearch = true
} = {}) => {
  const normalized = []
  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i]
    if (!doc || typeof doc.title !== 'string' || !doc.title.trim()) continue
    const url = normalizeDocUrl(doc.url)
    if (!url) continue
    const tags = Array.isArray(doc.tags) ? doc.tags.map(String).filter(Boolean) : []
    const categories = Array.isArray(doc.categories) ? doc.categories.map(String).filter(Boolean) : []
    const sections = normalizeSections(doc.sections)
    const content = String(doc.content || '')
    normalized.push({
      id: i,
      title: doc.title.trim(),
      url,
      headings: String(doc.headings || ''),
      sections,
      sectionTitles: sections.map(s => s.title),
      content,
      contentChunks: chunkContent(content),
      tags,
      categories,
      encrypted: Boolean(doc.encrypted)
    })
  }

  const clampedThreshold = Number.isFinite(Number(threshold)) ? Math.min(1, Math.max(0, Number(threshold))) : 0.35
  const minLen = Math.max(1, parseInt(minMatchCharLength, 10) || 1)

  const fuse = new Fuse(normalized, {
    includeScore: true,
    includeMatches: true,
    ignoreLocation: true,
    threshold: clampedThreshold,
    minMatchCharLength: minLen,
    useExtendedSearch: Boolean(useExtendedSearch),
    keys: [
      { name: 'title', weight: 0.42 },
      { name: 'tags', weight: 0.22 },
      { name: 'categories', weight: 0.16 },
      { name: 'sectionTitles', weight: 0.12 },
      { name: 'contentChunks', weight: 0.08 }
    ]
  })

  return {
    fuse,
    docs: normalized,
    facets: collectFacets(normalized),
    useExtendedSearch: Boolean(useExtendedSearch)
  }
}

export const getFuseFacets = bundle => bundle?.facets || { categories: [], tags: [] }

const matchesFacet = (doc, category, tag) => {
  if (category && !(doc.categories || []).includes(category)) return false
  if (tag && !(doc.tags || []).includes(tag)) return false
  return true
}

const extractMatchedTerms = (matches, rawTerms) => {
  const out = [...rawTerms]
  if (Array.isArray(matches)) {
    for (const m of matches) {
      if (!m || typeof m.value !== 'string' || !Array.isArray(m.indices)) continue
      for (const [start, end] of m.indices) {
        const piece = m.value.slice(start, end + 1).trim()
        if (piece.length >= 2 && piece.length <= 32) out.push(piece)
      }
    }
  }
  return [...new Set(out)].slice(0, 10)
}

const buildItem = (doc, { rawTerms, matches, topN, subResultsLimit, origin }) => {
  let parsedUrl
  try {
    const resolved = new URL(doc.url, origin)
    if (!['http:', 'https:'].includes(resolved.protocol)) return null
    parsedUrl = resolved
  } catch {
    return null
  }

  const highlightTerms = extractMatchedTerms(matches, rawTerms)
  if (highlightTerms.length) {
    parsedUrl.searchParams.set('highlight', highlightTerms.slice(0, 8).join(' '))
  }

  const titleRes = highlightInlineText(doc.title, highlightTerms)
  const titleHtml = titleRes.html || escapeHtml(doc.title)

  const contentMatches = highlightTerms.length ? findMatches(highlightTerms, doc.content) : []
  const contentSlices = mergeMatchesIntoSlices(doc.content, contentMatches, { maxLength: 140, preContext: 28, topN })
  const snippetsHtml = contentSlices.length
    ? contentSlices.map(slice => `<p class="search-result">${highlightTextHtml(doc.content, slice)}</p>`).join('')
    : (rawTerms.length === 0 && doc.content
        ? `<p class="search-result">${escapeHtml(doc.content.slice(0, 120))}${doc.content.length > 120 ? '...' : ''}</p>`
        : '')

  const subResults = !doc.encrypted && highlightTerms.length
    ? matchSections(doc.sections, highlightTerms, parsedUrl.href, { limit: subResultsLimit })
    : []

  return {
    href: parsedUrl.href,
    titleHtml,
    snippetsHtml,
    subResults,
    categories: Array.isArray(doc.categories) ? doc.categories : [],
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    highlightTerms,
    encrypted: Boolean(doc.encrypted)
  }
}

export const searchFuseIndex = (bundle, query, {
  topN = 1,
  subResultsLimit = 3,
  category = '',
  tag = '',
  origin = typeof location !== 'undefined' ? location.origin : 'https://site.test'
} = {}) => {
  if (!bundle?.fuse) return []
  const trimmed = String(query ?? '').trim()

  if (!trimmed) {
    if (!category && !tag) return []
    const filtered = []
    for (const doc of bundle.docs || []) {
      if (!matchesFacet(doc, category, tag)) continue
      const item = buildItem(doc, { rawTerms: [], matches: [], topN, subResultsLimit: 0, origin })
      if (item) filtered.push(item)
    }
    return filtered
  }

  const { positiveQuery, excludeTerms, rawTerms } = parseExtendedQuery(trimmed, bundle.useExtendedSearch)

  if (!positiveQuery && excludeTerms.length) {
    const filtered = []
    for (const doc of bundle.docs || []) {
      if (!matchesFacet(doc, category, tag) || containsExcluded(doc, excludeTerms)) continue
      const item = buildItem(doc, { rawTerms: [], matches: [], topN, subResultsLimit: 0, origin })
      if (item) filtered.push(item)
    }
    return filtered
  }

  let rawResults = bundle.fuse.search(positiveQuery)

  // 扩展搜索多词 AND 无命中且未显式使用逻辑符时，优雅降级为 OR 召回。
  if (!rawResults.length && bundle.useExtendedSearch && rawTerms.length >= 2 && !/[|^'$]/.test(positiveQuery)) {
    rawResults = bundle.fuse.search(rawTerms.join(' | '))
  }

  const items = []
  for (const res of rawResults) {
    if (!matchesFacet(res.item, category, tag) || containsExcluded(res.item, excludeTerms)) continue
    const item = buildItem(res.item, {
      rawTerms,
      matches: res.matches,
      topN,
      subResultsLimit,
      origin
    })
    if (item) items.push(item)
  }

  return items
}
