// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import MiniSearch from 'minisearch'
import { escapeHtml } from '../shared/html.js'
import { findMatches, mergeMatchesIntoSlices, highlightTextHtml } from './highlight.js'

const LATIN_TOKEN_RE = /[a-z0-9]+(?:[+#]+|(?:[-._/]+[a-z0-9]+)+[+#]*)?/g
const CJK_RUN_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu

export const tokenize = (text, mode = 'index') => {
  const lower = String(text ?? '').toLowerCase()
  if (!lower) return []
  const tokens = []

  for (const match of lower.matchAll(LATIN_TOKEN_RE)) {
    const token = match[0]
    tokens.push(token)
    if (/[-._/]/.test(token)) {
      for (const part of token.split(/[-._/]+/)) {
        if (part && part !== token) tokens.push(part)
      }
    }
  }

  for (const match of lower.matchAll(CJK_RUN_RE)) {
    const run = match[0]
    if (run.length === 1) {
      tokens.push(run)
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        tokens.push(run.slice(i, i + 2))
      }
      if (mode === 'index') {
        tokens.push(run.slice(-1))
      }
    }
  }

  return tokens
}

const normalizeDocUrl = raw => {
  let decoded = String(raw || '').trim()
  if (!decoded) return ''
  try {
    decoded = decodeURIComponent(decoded)
  } catch {}
  return /^https?:\/\//i.test(decoded)
    ? decoded.replace(/^(https?:\/\/)(.*)$/i, (_, proto, rest) => proto + rest.replace(/\/{2,}/g, '/'))
    : decoded.replace(/\/{2,}/g, '/')
}

export const createMiniSearchIndex = (docs = []) => {
  const index = new MiniSearch({
    fields: ['title', 'tagsText', 'categoriesText', 'headings', 'content'],
    storeFields: ['title', 'url', 'tags', 'categories', 'content', 'encrypted'],
    tokenize: text => tokenize(text, 'index'),
    searchOptions: {
      tokenize: text => tokenize(text, 'query'),
      boost: { title: 8, tagsText: 5, categoriesText: 4, headings: 3, content: 1 },
      prefix: true,
      fuzzy: term => (/^[a-z0-9]{4,}$/i.test(term) ? (term.length <= 4 ? 1 : 0.25) : false),
      combineWith: 'AND'
    }
  })

  const normalized = []
  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i]
    if (!doc || typeof doc.title !== 'string' || !doc.title.trim()) continue
    const url = normalizeDocUrl(doc.url)
    if (!url) continue
    const tags = Array.isArray(doc.tags) ? doc.tags.map(String).filter(Boolean) : []
    const categories = Array.isArray(doc.categories) ? doc.categories.map(String).filter(Boolean) : []
    normalized.push({
      id: i,
      title: doc.title.trim(),
      url,
      headings: String(doc.headings || ''),
      content: String(doc.content || ''),
      tags,
      categories,
      tagsText: tags.join(' '),
      categoriesText: categories.join(' '),
      encrypted: Boolean(doc.encrypted)
    })
  }

  index.addAll(normalized)
  return index
}

export const searchMiniIndex = (index, query, { topN = 1, origin = typeof location !== 'undefined' ? location.origin : 'https://site.test' } = {}) => {
  const trimmed = String(query ?? '').trim()
  if (!index || !trimmed) return []

  const rawTerms = trimmed.split(/\s+/).filter(Boolean)
  const results = index.search(trimmed)
  const items = []

  for (const hit of results) {
    let parsedUrl
    try {
      const resolved = new URL(hit.url, origin)
      if (!['http:', 'https:'].includes(resolved.protocol)) continue
      parsedUrl = resolved
    } catch {
      continue
    }

    const highlightTerms = [...new Set([...rawTerms, ...(hit.terms || [])])]
    parsedUrl.searchParams.set('highlight', rawTerms.join(' '))

    const titleMatches = findMatches(highlightTerms, hit.title)
    const titleHits = []
    for (const m of titleMatches) {
      if (!titleHits.length || m.position >= titleHits[titleHits.length - 1].position + titleHits[titleHits.length - 1].length) {
        titleHits.push({ position: m.position, length: m.length })
      }
    }
    const titleHtml = titleHits.length
      ? highlightTextHtml(hit.title, {
          start: 0,
          end: hit.title.length,
          hits: titleHits,
          hasMoreBefore: false,
          hasMoreAfter: false
        })
      : escapeHtml(hit.title)

    const contentMatches = findMatches(highlightTerms, hit.content)
    const contentSlices = mergeMatchesIntoSlices(hit.content, contentMatches, { maxLength: 120, preContext: 24, topN })
    const snippetsHtml = contentSlices.map(slice => `<p class="search-result">${highlightTextHtml(hit.content, slice)}</p>`).join('')

    items.push({
      href: parsedUrl.href,
      titleHtml,
      snippetsHtml,
      encrypted: Boolean(hit.encrypted)
    })
  }

  return items
}
