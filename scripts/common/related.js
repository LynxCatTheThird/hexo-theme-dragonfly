// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { extractCleanText, isEncryptedPost } = require('./search-content')
const { isAiLevelTag, shouldHideAiTags } = require('./tags')

const TEXT_SLICE_LIMIT = 4000
const MIN_TEXT_ONLY_COSINE = 0.08
const SERIES_BONUS = 8.0
const TEXT_COSINE_WEIGHT = 6.0

const STOPWORDS = new Set([
  // 中文高频虚词与通用功能词
  '我们', '你们', '他们', '她们', '它们', '这个', '那个', '这些', '那些', '这里', '那里',
  '一个', '一些', '一种', '一样', '一般', '一直', '一起', '已经', '可以', '可能', '应该',
  '需要', '进行', '通过', '使用', '如果', '因为', '所以', '但是', '不过', '虽然', '然后',
  '或者', '以及', '并且', '而且', '还是', '不是', '没有', '不会', '不能', '自己', '这样',
  '那样', '如何', '什么', '为什么', '时候', '问题', '方式', '方法', '情况', '内容', '文章',
  '大家', '其实', '比较', '非常', '基本', '主要', '直接', '目前', '现在', '开始', '最后',
  '比如', '例如', '对于', '关于', '基于', '由于', '同时', '此外', '另外', '其中', '之后',
  // 英文高频停用词
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'are', 'was', 'were', 'not', 'but',
  'have', 'has', 'had', 'you', 'your', 'can', 'will', 'all', 'into', 'more', 'also', 'when',
  'what', 'how', 'use', 'using', 'used', 'its', 'our', 'they', 'them', 'their', 'there',
  'here', 'about', 'after', 'before', 'other', 'some', 'such', 'only', 'than', 'then',
  'them', 'these', 'those', 'very', 'just', 'like', 'make', 'made', 'does', 'did', 'been',
  'being', 'over', 'most', 'each', 'many', 'much', 'into', 'onto', 'http', 'https', 'www',
  'com', 'org', 'net', 'html', 'true', 'false', 'null', 'undefined'
])

const zhSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
  : null

const toArray = collection => {
  if (!collection) return []
  if (Array.isArray(collection)) return collection
  if (Array.isArray(collection.data)) return collection.data
  if (typeof collection.toArray === 'function') return collection.toArray()
  return Array.from(collection)
}

const getPostTimestamp = post => {
  if (!post?.date) return 0
  const val = typeof post.date.valueOf === 'function' ? post.date.valueOf() : new Date(post.date).getTime()
  return Number.isFinite(val) ? val : 0
}

const extractCategoryPath = post => {
  const names = []
  for (const item of toArray(post?.categories)) {
    const name = typeof item === 'string' ? item.trim() : String(item?.name || '').trim()
    if (name) names.push(name)
  }
  return names
}

const extractVisibleTagNames = (post, hideAi) => {
  const seen = new Set()
  const names = []
  for (const item of toArray(post?.tags)) {
    const name = typeof item === 'string' ? item.trim() : String(item?.name || '').trim()
    if (!name || seen.has(name)) continue
    if (hideAi && isAiLevelTag(name)) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

const isEligiblePost = (post, hideEncrypted) => {
  if (!post || !post.path) return false
  if (post.published === false || post.hidden === true) return false
  if (hideEncrypted && isEncryptedPost(post)) return false
  return true
}

const addToken = (map, token, weight) => {
  if (!token || STOPWORDS.has(token)) return
  map.set(token, (map.get(token) || 0) + weight)
}

const tokenizeInto = (text, map, weight = 1) => {
  if (!text) return
  const input = String(text)

  // 提取 ASCII 技术词（保留 c++ / c# / node.js / css 等）
  const asciiMatches = input.match(/[A-Za-z][A-Za-z0-9+#._-]{1,24}/g)
  if (asciiMatches) {
    for (const raw of asciiMatches) {
      const token = raw.toLowerCase().replace(/[._-]+$/g, '')
      if (token.length >= 2) addToken(map, token, weight)
    }
  }

  // 使用 Node 22 原生 Intl.Segmenter 对连续中文片段分词
  const cjkSpans = input.match(/[\u4e00-\u9fff]{2,}/g)
  if (!cjkSpans) return
  for (const span of cjkSpans) {
    if (zhSegmenter) {
      for (const seg of zhSegmenter.segment(span)) {
        if (!seg.isWordLike) continue
        const token = seg.segment
        if (token.length >= 2) addToken(map, token, weight)
      }
    } else {
      for (let i = 0; i < span.length - 1; i++) {
        addToken(map, span.slice(i, i + 2), weight)
      }
    }
  }
}

const computePostTokens = post => {
  const tf = new Map()
  if (post?.title) tokenizeInto(post.title, tf, 3)
  if (post?.content && !isEncryptedPost(post)) {
    const clean = extractCleanText(post.content).content.slice(0, TEXT_SLICE_LIMIT)
    if (clean) tokenizeInto(clean, tf, 1)
  }
  return tf
}

const sparseDot = (vecA, vecB) => {
  if (!vecA || !vecB || vecA.size === 0 || vecB.size === 0) return 0
  const [smaller, larger] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA]
  let sum = 0
  for (const [term, val] of smaller.entries()) {
    const other = larger.get(term)
    if (other) sum += val * other
  }
  return sum
}

const computeCategoryScore = (catsA, catsB) => {
  if (!catsA.length || !catsB.length) return 0
  let prefix = 0
  const minLen = Math.min(catsA.length, catsB.length)
  while (prefix < minLen && catsA[prefix] === catsB[prefix]) prefix++
  if (prefix > 0) {
    if (prefix === 1) return 1.2
    if (prefix === 2) return 3.2
    return 3.2 + (prefix - 2) * 2.2
  }
  const setA = new Set(catsA)
  let shared = 0
  for (const name of new Set(catsB)) {
    if (setA.has(name)) shared++
  }
  return shared * 1.0
}

const corpusCache = new WeakMap()

const buildCorpusIndex = (posts, { hideAi, hideEncrypted, useText }) => {
  const eligible = []
  const byPath = new Map()
  for (const post of posts) {
    if (!isEligiblePost(post, hideEncrypted)) continue
    if (byPath.has(post.path)) continue
    byPath.set(post.path, post)
    eligible.push(post)
  }

  const tagDf = new Map()
  const postTags = new Map()
  const postCategories = new Map()
  const rawTokens = new Map()
  const termDf = new Map()
  let textDocCount = 0

  for (const post of eligible) {
    const tags = extractVisibleTagNames(post, hideAi)
    postTags.set(post.path, tags)
    for (const tag of tags) tagDf.set(tag, (tagDf.get(tag) || 0) + 1)
    postCategories.set(post.path, extractCategoryPath(post))

    if (useText && !isEncryptedPost(post)) {
      const tf = computePostTokens(post)
      if (tf.size > 0) {
        textDocCount++
        rawTokens.set(post.path, tf)
        for (const term of tf.keys()) {
          termDf.set(term, (termDf.get(term) || 0) + 1)
        }
      }
    }
  }

  const textVectors = new Map()
  if (useText && textDocCount > 0) {
    for (const [docPath, tf] of rawTokens.entries()) {
      const vec = new Map()
      let normSq = 0
      for (const [term, count] of tf.entries()) {
        const df = termDf.get(term) || 1
        // 忽略全站几乎每篇都出现的词，避免背景噪声拉高余弦值
        if (textDocCount >= 5 && df > textDocCount * 0.85) continue
        const idf = Math.log((textDocCount + 1) / (df + 1)) + 1
        const w = (1 + Math.log(count)) * idf
        vec.set(term, w)
        normSq += w * w
      }
      if (normSq > 0) {
        const norm = Math.sqrt(normSq)
        for (const [term, w] of vec.entries()) vec.set(term, w / norm)
        textVectors.set(docPath, vec)
      }
    }
  }

  return {
    eligible,
    totalDocs: eligible.length,
    tagDf,
    postTags,
    postCategories,
    textVectors,
    termDf,
    textDocCount
  }
}

const getCorpusIndex = (sourceCollection, posts, opts) => {
  const key = `${opts.hideAi ? 1 : 0}:${opts.hideEncrypted ? 1 : 0}:${opts.useText ? 1 : 0}:${posts.length}`
  if (sourceCollection && typeof sourceCollection === 'object') {
    let bucket = corpusCache.get(sourceCollection)
    if (!bucket) {
      bucket = new Map()
      corpusCache.set(sourceCollection, bucket)
    }
    const cached = bucket.get(key)
    if (cached) return cached
    const built = buildCorpusIndex(posts, opts)
    bucket.set(key, built)
    return built
  }
  return buildCorpusIndex(posts, opts)
}

const collectFallbackPosts = currentPost => {
  const seen = new Map()
  const extraTags = new Map()
  const extraCats = new Map()
  const add = post => {
    if (post && post.path && !seen.has(post.path)) seen.set(post.path, post)
  }
  add(currentPost)
  for (const tag of toArray(currentPost?.tags)) {
    const tagName = typeof tag === 'string' ? tag.trim() : String(tag?.name || '').trim()
    for (const post of toArray(tag?.posts)) {
      add(post)
      if (post?.path && tagName) {
        if (!extraTags.has(post.path)) extraTags.set(post.path, [])
        extraTags.get(post.path).push(tagName)
      }
    }
  }
  for (const cat of toArray(currentPost?.categories)) {
    const catName = typeof cat === 'string' ? cat.trim() : String(cat?.name || '').trim()
    for (const post of toArray(cat?.posts)) {
      add(post)
      if (post?.path && catName) {
        if (!extraCats.has(post.path)) extraCats.set(post.path, [])
        extraCats.get(post.path).push(catName)
      }
    }
  }
  return { posts: Array.from(seen.values()), extraTags, extraCats }
}

const buildAdHocTextVector = (post, index) => {
  if (!post || isEncryptedPost(post) || index.textDocCount === 0) return null
  const tf = computePostTokens(post)
  if (tf.size === 0) return null
  const vec = new Map()
  let normSq = 0
  for (const [term, count] of tf.entries()) {
    const df = index.termDf.get(term) || 0
    if (df === 0) continue
    if (index.textDocCount >= 5 && df > index.textDocCount * 0.85) continue
    const idf = Math.log((index.textDocCount + 1) / (df + 1)) + 1
    const w = (1 + Math.log(count)) * idf
    vec.set(term, w)
    normSq += w * w
  }
  if (normSq <= 0) return null
  const norm = Math.sqrt(normSq)
  for (const [term, w] of vec.entries()) vec.set(term, w / norm)
  return vec
}

const getRelatedPosts = (currentPost, sitePosts, themeConfig = {}, hexo = null) => {
  if (!currentPost || !currentPost.path) return []
  const relatedCfg = themeConfig?.post?.related || {}
  const algorithm = relatedCfg.algorithm === 'taxonomy' ? 'taxonomy' : 'hybrid'
  const limit = Math.max(1, Number(relatedCfg.limit) || 6)
  const hideAi = shouldHideAiTags(themeConfig)
  const hideEncrypted = themeConfig?.encrypt?.noindex !== false
  const useText = algorithm === 'hybrid'

  let sourceCollection = sitePosts
  let posts = toArray(sitePosts)
  let fallbackMeta = null
  if (!posts.length && hexo?.locals && typeof hexo.locals.get === 'function') {
    sourceCollection = hexo.locals.get('posts')
    posts = toArray(sourceCollection)
  }
  if (!posts.length) {
    sourceCollection = null
    fallbackMeta = collectFallbackPosts(currentPost)
    posts = fallbackMeta.posts
  }

  const curLang = themeConfig?.i18n?.enable && currentPost.lang ? String(currentPost.lang).toLowerCase() : null
  if (curLang) {
    posts = posts.filter(post => !post?.lang || String(post.lang).toLowerCase() === curLang)
    sourceCollection = null
  }

  const index = getCorpusIndex(sourceCollection, posts, { hideAi, hideEncrypted, useText })
  if (index.eligible.length === 0) return []

  const curSeries = typeof currentPost.series === 'string' ? currentPost.series.trim() : ''
  const curCats = index.postCategories.get(currentPost.path) || extractCategoryPath(currentPost)
  const curTags = index.postTags.get(currentPost.path) || extractVisibleTagNames(currentPost, hideAi)
  const curTagSet = new Set(curTags)
  const curVec = useText && !isEncryptedPost(currentPost)
    ? (index.textVectors.get(currentPost.path) || buildAdHocTextVector(currentPost, index))
    : null

  const totalDocs = Math.max(1, index.totalDocs)
  const scored = []

  for (const candidate of index.eligible) {
    if (candidate.path === currentPost.path) continue
    if (candidate.related_posts === false) continue

    let structuralScore = 0

    // 1. 同系列强关联
    const candSeries = typeof candidate.series === 'string' ? candidate.series.trim() : ''
    if (curSeries && candSeries && curSeries === candSeries) {
      structuralScore += SERIES_BONUS
    }

    // 2. 多级分类前缀匹配
    const candCatsRaw = index.postCategories.get(candidate.path) || []
    const candCats = candCatsRaw.length ? candCatsRaw : (fallbackMeta?.extraCats.get(candidate.path) || [])
    structuralScore += computeCategoryScore(curCats, candCats)

    // 3. 可见标签 IDF 加权
    if (curTagSet.size > 0) {
      const candTagsRaw = index.postTags.get(candidate.path) || []
      const candTags = candTagsRaw.length
        ? candTagsRaw
        : (fallbackMeta?.extraTags.get(candidate.path) || []).filter(name => !(hideAi && isAiLevelTag(name)))
      for (const tag of candTags) {
        if (!curTagSet.has(tag)) continue
        const df = index.tagDf.get(tag) || 1
        const idf = Math.max(0.8, Math.log(1 + totalDocs / df))
        structuralScore += 1.4 * idf
      }
    }

    // 4. 标题与正文 TF-IDF 余弦相似度（仅公开文章参与）
    let cosine = 0
    if (curVec) {
      const candVec = index.textVectors.get(candidate.path)
      if (candVec) cosine = sparseDot(curVec, candVec)
    }

    if (structuralScore <= 0 && cosine < MIN_TEXT_ONLY_COSINE) continue
    const score = structuralScore + cosine * TEXT_COSINE_WEIGHT
    if (score <= 0) continue

    scored.push({
      post: candidate,
      title: candidate.title,
      path: candidate.path,
      cover: candidate.cover,
      cover_type: candidate.cover_type,
      created: candidate.date,
      updated: candidate.updated,
      score,
      timestamp: getPostTimestamp(candidate)
    })
  }

  scored.sort((a, b) => {
    const scoreDiff = Math.round((b.score - a.score) * 1e6)
    if (scoreDiff !== 0) return scoreDiff
    if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp
    return String(a.path).localeCompare(String(b.path))
  })

  return scored.slice(0, limit)
}

const sortBySeriesConfig = (posts, seriesConfig = {}) => {
  const orderBy = seriesConfig.order_by || 'title'
  const order = seriesConfig.order === -1 ? -1 : 1
  return posts.slice().sort((a, b) => {
    let cmp = 0
    if (orderBy === 'date') {
      cmp = getPostTimestamp(a) - getPostTimestamp(b)
    } else {
      cmp = String(a.title || '').toUpperCase().localeCompare(String(b.title || '').toUpperCase())
    }
    if (cmp !== 0) return order === 1 ? cmp : -cmp
    return String(a.path || '').localeCompare(String(b.path || ''))
  })
}

const resolvePostPagination = (page, sitePosts, themeConfig = {}) => {
  const mode = themeConfig?.post?.pagination
  if (!page || !mode) return { prev: null, next: null }

  const hideEncrypted = themeConfig?.encrypt?.noindex !== false
  const scope = themeConfig?.post?.pagination_scope === 'category' ? 'category' : 'all'
  const rawPosts = toArray(sitePosts)

  // 无全站文章集合时回退至 Hexo 注入的 page.prev / page.next，仍尊重加密跳过规则。
  if (!rawPosts.length) {
    const pick = post => (post && !(hideEncrypted && isEncryptedPost(post)) ? post : null)
    const pPrev = pick(page.prev)
    const pNext = pick(page.next)
    return mode === 2 ? { prev: pPrev, next: pNext } : { prev: pNext, next: pPrev }
  }

  const curLang = themeConfig?.i18n?.enable && page.lang ? String(page.lang).toLowerCase() : null
  const eligible = []
  const seen = new Set()
  for (const post of rawPosts) {
    if (!post || !post.path || seen.has(post.path)) continue
    if (post.path !== page.path && !isEligiblePost(post, hideEncrypted)) continue
    if (curLang && post.path !== page.path && post.lang && String(post.lang).toLowerCase() !== curLang) continue
    seen.add(post.path)
    eligible.push(post)
  }
  if (!seen.has(page.path) && page.path) eligible.push(page)

  // 1. 同系列文章优先按系列阅读顺序串联上一篇 / 下一篇。
  const curSeries = typeof page.series === 'string' ? page.series.trim() : ''
  if (curSeries) {
    const seriesPool = eligible.filter(post => typeof post.series === 'string' && post.series.trim() === curSeries)
    if (seriesPool.length > 1) {
      const ordered = sortBySeriesConfig(seriesPool, themeConfig?.series)
      const idx = ordered.findIndex(post => post.path === page.path)
      if (idx !== -1) {
        return {
          prev: idx > 0 ? ordered[idx - 1] : null,
          next: idx < ordered.length - 1 ? ordered[idx + 1] : null
        }
      }
    }
  }

  // 2. 作用域筛选：all（默认）或 category（匹配当前文章最深层分类）。
  let pool = eligible
  if (scope === 'category') {
    const curCats = extractCategoryPath(page)
    if (curCats.length > 0) {
      const leaf = curCats[curCats.length - 1]
      pool = eligible.filter(post => post.path === page.path || extractCategoryPath(post).includes(leaf))
    }
  }

  // 与 Hexo 默认 post 生成器保持一致：按 date 降序排列（索引小为较新，索引大为较旧）。
  const ordered = pool.slice().sort((a, b) => {
    const diff = getPostTimestamp(b) - getPostTimestamp(a)
    if (diff !== 0) return diff
    return String(a.path || '').localeCompare(String(b.path || ''))
  })

  const idx = ordered.findIndex(post => post.path === page.path)
  if (idx === -1) return { prev: null, next: null }
  const newer = idx > 0 ? ordered[idx - 1] : null
  const older = idx < ordered.length - 1 ? ordered[idx + 1] : null
  return mode === 2 ? { prev: newer, next: older } : { prev: older, next: newer }
}

module.exports = {
  getRelatedPosts,
  resolvePostPagination,
  tokenizeInto,
  extractCategoryPath,
  extractVisibleTagNames
}
