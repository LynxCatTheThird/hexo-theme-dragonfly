// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import Fuse from 'fuse.js'
import { collectFacets, normalizeSearchDocs, matchesFacet, buildSearchItem } from './highlight.js'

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
  const normalized = normalizeSearchDocs(docs, base => ({
    ...base,
    sectionTitles: base.sections.map(s => s.title),
    contentChunks: chunkContent(base.content)
  }))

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

const buildItem = (doc, { rawTerms, matches, topN, subResultsLimit, origin }) => buildSearchItem(doc, {
  highlightTerms: extractMatchedTerms(matches, rawTerms),
  rawTerms,
  topN,
  subResultsLimit,
  origin
})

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
