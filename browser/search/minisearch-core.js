// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import MiniSearch from 'minisearch'
import { escapeHtml } from '../shared/html.js'
import { findMatches, mergeMatchesIntoSlices, highlightTextHtml, highlightInlineText, matchSections, collectFacets } from './highlight.js'

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const CJK_RUN_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu
const WORD_TOKEN_RE = /[\p{L}\p{N}]+(?:[+#]+|(?:[-._/]+[\p{L}\p{N}]+)+[+#]*)?/gu
const MIXED_SPLIT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+|[\p{L}\p{N}]+(?:[+#]+|(?:[-._/]+[\p{L}\p{N}]+)+[+#]*)?/gu

const ZH_STOP_WORDS = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一', '个', '上', '也', '很', '到', '说', '要', '去', '你', '会', '着', '之', '与', '及', '或', '而', '但', '并', '这', '那', '中', '为', '以', '于'
])

let cjkSegmenter
const getSegmenter = () => {
  if (cjkSegmenter !== undefined) return cjkSegmenter
  try {
    cjkSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
      : null
  } catch {
    cjkSegmenter = null
  }
  return cjkSegmenter
}

const segmentCjkRun = (run, mode = 'index') => {
  const seg = getSegmenter()
  if (!seg) {
    if (run.length === 1) return [run]
    const out = []
    for (let i = 0; i < run.length - 1; i++) out.push(run.slice(i, i + 2))
    if (mode === 'index') out.push(run.slice(-1))
    return out
  }

  const raw = []
  for (const part of seg.segment(run)) {
    if (part.isWordLike && part.segment) raw.push(part.segment)
  }
  if (!raw.length) return [run]

  const tokens = []
  let singleRun = ''
  const flushSingles = () => {
    if (!singleRun) return
    if (singleRun.length === 1) {
      tokens.push(singleRun)
    } else {
      for (let i = 0; i < singleRun.length - 1; i++) {
        tokens.push(singleRun.slice(i, i + 2))
      }
      if (mode === 'index') {
        for (const ch of singleRun) tokens.push(ch)
      }
    }
    singleRun = ''
  }

  for (const word of raw) {
    if (word.length === 1) {
      singleRun += word
    } else {
      flushSingles()
      tokens.push(word)
    }
  }
  flushSingles()
  return tokens
}

export const tokenize = (text, mode = 'index') => {
  const lower = String(text ?? '').toLowerCase()
  if (!lower) return []
  const tokens = []

  const nonCjk = lower.replace(CJK_RUN_RE, ' ')
  for (const match of nonCjk.matchAll(WORD_TOKEN_RE)) {
    const token = match[0]
    tokens.push(token)
    if (/[-._/]/.test(token)) {
      for (const part of token.split(/[-._/]+/)) {
        if (part && part !== token) tokens.push(part)
      }
    }
  }

  for (const match of lower.matchAll(CJK_RUN_RE)) {
    tokens.push(...segmentCjkRun(match[0], mode))
  }

  return tokens
}

const buildZhDictIndex = words => {
  const byFirst = new Map()
  for (const w of words) {
    if (!w || !CJK_CHAR_RE.test(w[0])) continue
    const first = w[0]
    let bucket = byFirst.get(first)
    if (!bucket) {
      bucket = []
      byFirst.set(first, bucket)
    }
    bucket.push(w)
  }
  for (const bucket of byFirst.values()) {
    bucket.sort((a, b) => b.length - a.length)
  }
  return byFirst
}

/**
 * 借鉴 @easyops-cn/docusaurus-search-local 的客户端回溯切分：
 * 使用全站索引词表 zhDictIndex 对连续中文查询做精确词、前缀联想与单字容错跳过切分。
 */
export const cutZhWords = (token, zhDictIndex) => {
  if (!token || !zhDictIndex || !zhDictIndex.size) return []
  const capped = token.slice(0, 24)
  const maxMissed = Math.min(2, Math.floor(capped.length / 2))
  const results = []
  let steps = 0
  const MAX_STEPS = 220

  const cut = (sub, missed, carry) => {
    if (++steps > MAX_STEPS) return
    if (!sub) {
      if (carry.length) results.push({ missed, term: carry })
      return
    }
    const bucket = zhDictIndex.get(sub[0]) || []
    let matched = false
    let matchedPrefixLen = 0

    for (const word of bucket) {
      if (sub.startsWith(word)) {
        matched = true
        const nextCarry = carry.concat({ value: word, trailing: false })
        if (sub.length > word.length) cut(sub.slice(word.length), missed, nextCarry)
        else results.push({ missed, term: nextCarry })
      } else if (word.length > 1) {
        const maxLen = Math.min(word.length - 1, sub.length)
        for (let len = maxLen; len > matchedPrefixLen; len--) {
          const prefix = word.slice(0, len)
          if (sub.startsWith(prefix)) {
            matchedPrefixLen = len
            matched = true
            const nextCarry = carry.concat({ value: prefix, trailing: true })
            if (sub.length > len) cut(sub.slice(len), missed, nextCarry)
            else results.push({ missed, term: nextCarry })
            break
          }
        }
      }
      if (steps > MAX_STEPS) return
    }

    if (!matched && missed < maxMissed) {
      cut(sub.slice(1), missed + 1, carry)
    }
  }

  cut(capped, 0, [])

  results.sort((a, b) => {
    const am = a.missed > 0 ? 1 : 0
    const bm = b.missed > 0 ? 1 : 0
    if (am !== bm) return am - bm
    if (a.missed !== b.missed) return a.missed - b.missed
    return a.term.length - b.term.length
  })

  const seen = new Set()
  const unique = []
  for (const item of results) {
    const key = item.term.map(t => `${t.value}${t.trailing ? '*' : ''}`).join('|')
    if (!seen.has(key)) {
      seen.add(key)
      unique.push({ missed: item.missed, term: item.term })
      if (unique.length >= 6) break
    }
  }
  return unique
}

const buildSmartTerms = (query, zhDictIndex) => {
  const segments = String(query ?? '').toLowerCase().match(MIXED_SPLIT_RE) || []
  if (!segments.length) return []

  const perSegment = segments.slice(0, 10).map(seg => {
    if (CJK_CHAR_RE.test(seg)) {
      const cutList = cutZhWords(seg, zhDictIndex)
      const segTokens = segmentCjkRun(seg, 'query').map(v => ({ value: v, trailing: false }))
      const combined = []
      const seen = new Set()
      for (const candidate of [...cutList, ...(segTokens.length ? [{ missed: 0, term: segTokens }] : [])]) {
        const key = candidate.term.map(t => `${t.value}${t.trailing ? '*' : ''}`).join('|')
        if (!seen.has(key)) {
          seen.add(key)
          combined.push(candidate)
        }
      }
      return combined.slice(0, 4)
    }
    return [{ missed: 0, term: [{ value: seg, trailing: false }] }]
  })

  const MAX_COMBOS = 12
  const combos = []
  const combine = (idx, acc, missed) => {
    if (combos.length >= MAX_COMBOS) return
    if (idx === perSegment.length) {
      if (acc.length) combos.push({ missed, term: acc })
      return
    }
    for (const choice of perSegment[idx]) {
      combine(idx + 1, acc.concat(choice.term), missed + choice.missed)
      if (combos.length >= MAX_COMBOS) return
    }
  }
  combine(0, [], 0)
  return combos
}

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

export const createMiniSearchIndex = (docs = []) => {
  const zhWords = new Set()
  const index = new MiniSearch({
    fields: ['title', 'tagsText', 'categoriesText', 'headings', 'content'],
    storeFields: ['title', 'url', 'tags', 'categories', 'headings', 'sections', 'content', 'encrypted'],
    tokenize: text => {
      const toks = tokenize(text, 'index')
      for (const t of toks) {
        if (CJK_CHAR_RE.test(t[0])) zhWords.add(t)
      }
      return toks
    },
    searchOptions: {
      tokenize: text => tokenize(text, 'query'),
      boost: { title: 8, tagsText: 5, categoriesText: 4, headings: 3, content: 1 }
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
    const sections = normalizeSections(doc.sections)
    normalized.push({
      id: i,
      title: doc.title.trim(),
      url,
      headings: String(doc.headings || ''),
      sections,
      content: String(doc.content || ''),
      tags,
      categories,
      tagsText: tags.join(' '),
      categoriesText: categories.join(' '),
      encrypted: Boolean(doc.encrypted)
    })
  }

  index.addAll(normalized)
  index._dfDocs = normalized
  index._dfZhDict = buildZhDictIndex(zhWords)
  index._dfFacets = collectFacets(normalized)
  return index
}

export const getMiniSearchFacets = index => index?._dfFacets || { categories: [], tags: [] }

const matchesFacet = (doc, category, tag) => {
  if (category && !(doc.categories || []).includes(category)) return false
  if (tag && !(doc.tags || []).includes(tag)) return false
  return true
}

const buildItem = (doc, { rawTerms, matchedTerms = [], topN, subResultsLimit, origin }) => {
  let parsedUrl
  try {
    const resolved = new URL(doc.url, origin)
    if (!['http:', 'https:'].includes(resolved.protocol)) return null
    parsedUrl = resolved
  } catch {
    return null
  }

  const lowerRaw = rawTerms.map(t => t.toLowerCase())
  const usefulMatched = matchedTerms.filter(term => {
    if (!term) return false
    if (CJK_CHAR_RE.test(term)) return term.length >= 2 || rawTerms.some(r => r.length === 1 && r === term)
    return term.length >= 2 && !lowerRaw.some(r => r.includes(term.toLowerCase()))
  })

  const highlightTerms = [...new Set([...rawTerms, ...usefulMatched.slice(0, 8)])]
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

const runSubstringFallback = (docs, query, { category, tag }) => {
  const lower = query.toLowerCase()
  const rawParts = lower.split(/\s+/).filter(Boolean)
  if (!rawParts.length) return []
  const hits = []

  for (const doc of docs) {
    if (!matchesFacet(doc, category, tag)) continue
    let score = 0
    const matched = []
    const tLow = doc.title.toLowerCase()
    const cLow = doc.categoriesText.toLowerCase()
    const tagLow = doc.tagsText.toLowerCase()
    const hLow = doc.headings.toLowerCase()
    const bLow = doc.content.toLowerCase()

    let allMatched = true
    for (const part of rawParts) {
      let partScore = 0
      if (tLow.includes(part)) partScore += 10
      if (tagLow.includes(part)) partScore += 6
      if (cLow.includes(part)) partScore += 5
      if (hLow.includes(part)) partScore += 4
      if (bLow.includes(part)) partScore += 2
      if (partScore > 0) {
        score += partScore
        matched.push(part)
      } else {
        allMatched = false
      }
    }

    if (score > 0 && (allMatched || rawParts.length >= 2)) {
      hits.push({ doc, score: allMatched ? score * 2 : score, terms: matched })
    }
  }

  hits.sort((a, b) => b.score - a.score)
  return hits
}

export const searchMiniIndex = (index, query, {
  topN = 1,
  subResultsLimit = 3,
  fuzzyDistance = 1,
  category = '',
  tag = '',
  origin = typeof location !== 'undefined' ? location.origin : 'https://site.test'
} = {}) => {
  if (!index) return []
  const docs = index._dfDocs || []
  const trimmed = String(query ?? '').trim()

  // 无关键词但选择了分类/标签快筛时，直接返回筛选结果列表。
  if (!trimmed) {
    if (!category && !tag) return []
    const filtered = []
    for (const doc of docs) {
      if (!matchesFacet(doc, category, tag)) continue
      const item = buildItem(doc, { rawTerms: [], matchedTerms: [], topN, subResultsLimit: 0, origin })
      if (item) filtered.push(item)
    }
    return filtered
  }

  const rawTerms = trimmed.split(/\s+/).filter(Boolean)
  const zhDict = index._dfZhDict || new Map()
  const smartList = buildSmartTerms(trimmed, zhDict)
  const maxDist = Math.max(0, parseInt(fuzzyDistance, 10) || 0)

  const seenIds = new Set()
  const mergedHits = []

  const collect = rawResults => {
    for (const hit of rawResults) {
      if (seenIds.has(hit.id)) continue
      if (!matchesFacet(hit, category, tag)) continue
      seenIds.add(hit.id)
      mergedHits.push(hit)
    }
  }

  const runTokens = (tokens, opts) => {
    const clean = tokens.filter(Boolean)
    if (!clean.length) return
    const q = clean.join(' ')
    collect(index.search(q, {
      tokenize: () => clean,
      boost: { title: 8, tagsText: 5, categoriesText: 4, headings: 3, content: 1 },
      ...opts
    }))
  }

  const termSets = smartList.length
    ? smartList
    : [{ missed: 0, term: tokenize(trimmed, 'query').map(v => ({ value: v, trailing: false })) }]

  // 拆分无跳字候选与跳字候选，并补充去停用词变体。
  const expandStopWords = list => {
    const extra = []
    for (const entry of list) {
      const filtered = entry.term.filter(t => !ZH_STOP_WORDS.has(t.value))
      if (filtered.length > 0 && filtered.length < entry.term.length) {
        extra.push({ missed: entry.missed, term: filtered })
      }
    }
    return [...list, ...extra]
  }
  const cleanSets = expandStopWords(termSets.filter(e => e.missed === 0))
  const missedSets = expandStopWords(termSets.filter(e => e.missed > 0))
  const fuzzyFn = maxDist > 0
    ? term => {
        if (CJK_CHAR_RE.test(term)) {
          return term.length > maxDist ? maxDist : false
        }
        if (/^[\p{L}\p{N}]{4,}$/u.test(term)) {
          return term.length <= 4 ? 1 : Math.min(maxDist, 0.25)
        }
        return false
      }
    : false

  // L1：无跳字精确全词 AND
  for (const { term } of cleanSets) {
    const values = term.map(t => t.value)
    const hasTrailing = term.some(t => t.trailing)
    runTokens(values, { combineWith: 'AND', prefix: hasTrailing, fuzzy: false })
  }

  // L2：无跳字前缀联想（对末尾词与未完词开启 prefix）
  for (const { term } of cleanSets) {
    const values = term.map(t => t.value)
    const lastIdx = values.length - 1
    runTokens(values, {
      combineWith: 'AND',
      prefix: (t, idx) => Boolean(term[idx]?.trailing) || idx === lastIdx,
      fuzzy: false
    })
  }

  // L3：精确连续子串（跨词中间子串优先于跳字/模糊，确保“度优化”精准排第一）
  const fallbackHits = runSubstringFallback(docs, trimmed, { category, tag })
  const exactSubHits = fallbackHits.filter(fb => fb.terms.length === rawTerms.length)
  for (const fb of exactSubHits) {
    if (seenIds.has(fb.doc.id)) continue
    seenIds.add(fb.doc.id)
    mergedHits.push({ ...fb.doc, terms: fb.terms })
  }

  // L4：语义词编辑距离容错（同时覆盖 ≥2 字中文语义词与 ≥4 字母英文词，带长度保护防噪音）
  if (fuzzyFn) {
    for (const { term } of cleanSets) {
      const values = term.map(t => t.value)
      runTokens(values, { combineWith: 'AND', prefix: true, fuzzy: fuzzyFn })
    }
  }

  // L5：单字跳错候选 + 多词丢词降级（当词数 >= 3 时，依次丢弃 1 词重试）
  for (const { term } of missedSets) {
    const values = term.map(t => t.value)
    runTokens(values, { combineWith: 'AND', prefix: true, fuzzy: fuzzyFn })
  }
  for (const { term } of cleanSets) {
    if (term.length < 3) continue
    for (let skip = term.length - 1; skip >= 0; skip--) {
      const subset = term.filter((_, idx) => idx !== skip).map(t => t.value)
      runTokens(subset, { combineWith: 'AND', prefix: true, fuzzy: fuzzyFn })
    }
  }

  // L6：剩余宽松子串兜底
  for (const fb of fallbackHits) {
    if (seenIds.has(fb.doc.id)) continue
    seenIds.add(fb.doc.id)
    mergedHits.push({ ...fb.doc, terms: fb.terms })
  }

  const items = []
  for (const hit of mergedHits) {
    const item = buildItem(hit, {
      rawTerms,
      matchedTerms: Array.isArray(hit.terms) ? hit.terms : [],
      topN,
      subResultsLimit,
      origin
    })
    if (item) items.push(item)
  }

  return items
}
