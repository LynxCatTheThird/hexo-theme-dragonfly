// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { resolvePrimaryLanguage } = require('./search-content')

const EXTERNAL_URL_RE = /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i
const DOC_EXT_RE = /\.(?:md|markdown|mkd|mkdn|mdwn|mdtxt|mdtext|html?|pug|ejs|swig|njk)$/i
const SITE_OVERRIDE_KEYS = ['title', 'subtitle', 'description', 'author']
const THEME_OVERRIDE_KEYS = [
  'menu',
  'social',
  'nav',
  'banner',
  'home',
  'aside',
  'footer',
  'post',
  'notice',
  'encrypt',
  'search',
  'error_404'
]
const REPLACE_WHOLE_KEYS = new Set(['menu', 'social'])

const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const toArray = collection => {
  if (!collection) return []
  if (Array.isArray(collection)) return collection
  if (Array.isArray(collection.data)) return collection.data
  if (typeof collection.toArray === 'function') return collection.toArray()
  return Array.from(collection)
}

const normalizeRoot = (root = '/') => {
  const value = String(root || '/').trim()
  if (!value || value === '/') return '/'
  return '/' + value.replace(/^\/+|\/+$/g, '') + '/'
}

const trimSlashes = value => String(value || '').trim().replace(/^\/+|\/+$/g, '')

const normalizeSlashes = value => String(value || '').replace(/\\/g, '/')

const deepMergeClone = (base, override) => {
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return Array.isArray(override) ? override.slice() : override
  }
  const out = { ...base }
  for (const [key, val] of Object.entries(override)) {
    if (val === undefined) continue
    if (REPLACE_WHOLE_KEYS.has(key)) {
      out[key] = isPlainObject(val) ? structuredClone(val) : val
    } else if (isPlainObject(val) && isPlainObject(base[key])) {
      out[key] = deepMergeClone(base[key], val)
    } else if (Array.isArray(val)) {
      out[key] = structuredClone(val)
    } else if (isPlainObject(val)) {
      out[key] = structuredClone(val)
    } else {
      out[key] = val
    }
  }
  return out
}

const flattenDict = (obj, out = {}, prefix = '') => {
  if (!isPlainObject(obj)) return out
  for (const [key, val] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key
    if (isPlainObject(val)) {
      flattenDict(val, out, full)
    } else if (val !== undefined && val !== null) {
      out[full] = String(val)
    }
  }
  return out
}

const isI18nEnabled = themeConfig => Boolean(themeConfig?.i18n?.enable)

const normalizeI18nConfig = (themeConfig = {}, hexoConfig = {}) => {
  const raw = isPlainObject(themeConfig?.i18n) ? themeConfig.i18n : {}
  const enable = Boolean(raw.enable)
  const rawLocales = isPlainObject(raw.locales) ? raw.locales : {}
  const configuredCodes = Object.keys(rawLocales).map(k => String(k).trim()).filter(Boolean)

  let defaultLang = raw.default_lang != null && String(raw.default_lang).trim()
    ? String(raw.default_lang).trim()
    : resolvePrimaryLanguage(hexoConfig?.language, configuredCodes[0] || 'zh-CN')

  if (configuredCodes.length) {
    const exactOrCase = configuredCodes.find(c => c.toLowerCase() === defaultLang.toLowerCase())
    if (exactOrCase) defaultLang = exactOrCase
  }

  const prefixDefault = Boolean(raw.prefix_default_locale)
  const rawMissing = String(raw.missing_translation || 'home').trim().toLowerCase()
  const missingTranslation = ['hide', 'home', 'fallback_notice'].includes(rawMissing) ? rawMissing : 'home'
  const switcher = raw.switcher !== false

  const orderedCodes = configuredCodes.includes(defaultLang)
    ? configuredCodes.slice()
    : [defaultLang, ...configuredCodes]

  const locales = []
  const localeMap = new Map()
  const codeLookup = new Map()
  const prefixLookup = new Map()

  for (const code of orderedCodes) {
    const entry = isPlainObject(rawLocales[code]) ? rawLocales[code] : {}
    const isDefault = code === defaultLang
    const explicitPrefix = entry.prefix != null ? trimSlashes(entry.prefix) : null
    const slugSegment = explicitPrefix || code.toLowerCase()
    const prefix = isDefault && !prefixDefault ? '' : slugSegment
    const label = entry.label != null && String(entry.label).trim() ? String(entry.label).trim() : code
    const hreflang = entry.hreflang != null && String(entry.hreflang).trim() ? String(entry.hreflang).trim() : code
    const fallbackPosts = Boolean(entry.fallback_posts)
    const ui = isPlainObject(entry.ui) ? entry.ui : null

    const siteOverrides = {}
    for (const key of SITE_OVERRIDE_KEYS) {
      if (entry[key] !== undefined && entry[key] !== null) {
        siteOverrides[key] = entry[key]
      }
    }

    const themeOverrides = {}
    for (const key of THEME_OVERRIDE_KEYS) {
      if (entry[key] !== undefined) {
        themeOverrides[key] = entry[key]
      }
    }

    const locale = {
      code,
      label,
      prefix,
      slugSegment,
      hreflang,
      isDefault,
      fallbackPosts,
      ui,
      siteOverrides,
      themeOverrides
    }

    locales.push(locale)
    localeMap.set(code, locale)
    codeLookup.set(code.toLowerCase(), code)
    if (slugSegment) {
      const segKey = slugSegment.toLowerCase()
      if (!prefixLookup.has(segKey)) prefixLookup.set(segKey, code)
    }
    if (prefix) {
      const prefKey = prefix.toLowerCase()
      if (!prefixLookup.has(prefKey)) prefixLookup.set(prefKey, code)
    }
  }

  return {
    enable,
    defaultLang,
    prefixDefault,
    missingTranslation,
    switcher,
    locales,
    localeMap,
    codeLookup,
    prefixLookup
  }
}

const matchLocaleCode = (token, i18nCfg) => {
  if (!token || !i18nCfg) return null
  const key = String(token).trim().toLowerCase()
  if (!key) return null
  return i18nCfg.codeLookup.get(key) || i18nCfg.prefixLookup.get(key) || null
}

const getLocaleEntry = (lang, i18nCfg) => {
  if (!i18nCfg) return null
  if (lang && i18nCfg.localeMap.has(lang)) return i18nCfg.localeMap.get(lang)
  const matched = matchLocaleCode(lang, i18nCfg)
  if (matched) return i18nCfg.localeMap.get(matched) || null
  return i18nCfg.localeMap.get(i18nCfg.defaultLang) || i18nCfg.locales[0] || null
}

const localePrefix = (lang, i18nCfg) => {
  if (!i18nCfg?.enable) return ''
  const entry = getLocaleEntry(lang, i18nCfg)
  return entry && entry.prefix ? `${entry.prefix}/` : ''
}

const stripPostRoot = source => {
  const norm = normalizeSlashes(source).replace(/^\/+/, '')
  if (norm.startsWith('_posts/')) return { kind: 'post', rel: norm.slice(7) }
  if (norm.startsWith('_drafts/')) return { kind: 'post', rel: norm.slice(8) }
  return { kind: 'page', rel: norm }
}

const detectDocLocale = (doc, i18nCfg) => {
  if (!i18nCfg) return { lang: 'en', source: 'default', matchedToken: null }
  const fallback = i18nCfg.defaultLang
  if (!doc) return { lang: fallback, source: 'default', matchedToken: null }

  // 1. 显式 Front-matter（跳过此前自动写入的标记）
  if (!doc._i18n_auto) {
    const rawFm = doc.lang || doc.language
    if (rawFm != null && String(rawFm).trim()) {
      const matched = matchLocaleCode(rawFm, i18nCfg)
      return { lang: matched || String(rawFm).trim(), source: 'frontmatter', matchedToken: String(rawFm).trim() }
    }
  }

  const rawSource = typeof doc.source === 'string' ? doc.source : ''
  if (rawSource) {
    const { rel } = stripPostRoot(rawSource)
    const segments = rel.split('/').filter(Boolean)

    // 2. 目录前缀：_posts/<lang>/... 或 <lang>/about/index.md
    if (segments.length >= 2) {
      const dirMatch = matchLocaleCode(segments[0], i18nCfg)
      if (dirMatch) {
        return { lang: dirMatch, source: 'dir', matchedToken: segments[0] }
      }
    }

    // 3. 文件名后缀：hello.<lang>.md 或 about/index.<lang>.md
    const fileName = segments[segments.length - 1] || ''
    const stem = fileName.replace(DOC_EXT_RE, '')
    const dotIdx = stem.lastIndexOf('.')
    if (dotIdx > 0) {
      const suffixToken = stem.slice(dotIdx + 1)
      const suffixMatch = matchLocaleCode(suffixToken, i18nCfg)
      if (suffixMatch) {
        return { lang: suffixMatch, source: 'suffix', matchedToken: suffixToken }
      }
    }
  }

  return { lang: fallback, source: 'default', matchedToken: null }
}

const resolveTranslationKey = (doc, i18nCfg, detected = null) => {
  if (!doc) return ''
  if (doc.translation_key != null && String(doc.translation_key).trim()) {
    return String(doc.translation_key).trim()
  }
  const rawSource = typeof doc.source === 'string' ? doc.source : ''
  if (!rawSource) return ''

  const { kind, rel } = stripPostRoot(rawSource)
  const segments = rel.split('/').filter(Boolean)
  if (!segments.length) return ''

  // 去掉首段语言目录（仅当目录名匹配配置语言时）
  if (segments.length >= 2 && matchLocaleCode(segments[0], i18nCfg)) {
    segments.shift()
  }

  // 去掉文件扩展名及尾部语言后缀
  const lastIdx = segments.length - 1
  let stem = segments[lastIdx].replace(DOC_EXT_RE, '')
  const dotIdx = stem.lastIndexOf('.')
  if (dotIdx > 0 && matchLocaleCode(stem.slice(dotIdx + 1), i18nCfg)) {
    stem = stem.slice(0, dotIdx)
  }
  segments[lastIdx] = stem

  // 页面将 foo/index 归一化为 foo，便于 about/index.md 与 about.en.md 自动配对
  if (kind === 'page' && segments.length >= 2 && segments[segments.length - 1].toLowerCase() === 'index') {
    segments.pop()
  }

  return `${kind}:${segments.join('/')}`
}

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const applyPostPermalinkLocale = (permalink, post, i18nCfg) => {
  if (!i18nCfg?.enable || !permalink) return permalink
  const detected = detectDocLocale(post, i18nCfg)
  const prefix = localePrefix(detected.lang, i18nCfg)

  let cleaned = normalizeSlashes(permalink).replace(/^\/+/, '')

  // 清理 _posts/<lang>/... 在默认 :title 规则下产生的重复目录段
  if (detected.source === 'dir' && detected.matchedToken) {
    const tokenRe = new RegExp(`(^|/)${escapeRegex(detected.matchedToken)}/(?=[^/])`, 'i')
    // 若 permalink 已以该 prefix 开头（例如自定义 permalink），不要误删首段 prefix
    if (!(prefix && cleaned.toLowerCase().startsWith(prefix.toLowerCase()))) {
      cleaned = cleaned.replace(tokenRe, '$1')
    }
  }

  // 清理 hello.<lang>.md 在默认 :title 规则下产生的 .<lang> 后缀
  if (detected.source === 'suffix' && detected.matchedToken) {
    const suffixRe = new RegExp(`\\.${escapeRegex(detected.matchedToken)}(?=/(?:index\\.html)?$|\\.html?$)`, 'i')
    cleaned = cleaned.replace(suffixRe, '')
  }

  if (!prefix) return cleaned
  if (cleaned.toLowerCase().startsWith(prefix.toLowerCase())) return cleaned
  return `${prefix}${cleaned}`
}

const normalizePageLocalePath = (page, i18nCfg) => {
  if (!i18nCfg?.enable || !page || !page.path) return page?.path || ''
  const detected = detectDocLocale(page, i18nCfg)
  const prefix = localePrefix(detected.lang, i18nCfg)
  let rel = normalizeSlashes(page.path).replace(/^\/+/, '')

  if (detected.source === 'suffix' && detected.matchedToken) {
    const suffixRe = new RegExp(`\\.${escapeRegex(detected.matchedToken)}(\\.html?)$`, 'i')
    rel = rel.replace(suffixRe, '$1')
  }

  if (detected.source === 'dir' && detected.matchedToken) {
    const dirPrefix = `${detected.matchedToken}/`
    if (rel.toLowerCase().startsWith(dirPrefix.toLowerCase())) {
      rel = rel.slice(dirPrefix.length)
    }
  }

  if (!prefix) return rel
  if (rel.toLowerCase().startsWith(prefix.toLowerCase())) return rel
  return `${prefix}${rel}`
}

const hasAnyLocalePrefix = (relPath, i18nCfg) => {
  const lower = relPath.toLowerCase()
  for (const locale of i18nCfg.locales) {
    if (!locale.prefix) continue
    const pref = `${locale.prefix.toLowerCase()}/`
    if (lower === locale.prefix.toLowerCase() || lower.startsWith(pref)) {
      return true
    }
  }
  return false
}

const localeUrl = (rawPath, lang, i18nCfg, root = '/') => {
  const input = rawPath == null ? '' : String(rawPath).trim()
  if (!input || EXTERNAL_URL_RE.test(input)) return input

  const baseRoot = normalizeRoot(root)
  const suffixMatch = input.match(/^([^?#]*)([?#].*)?$/)
  const pathPart = suffixMatch ? suffixMatch[1] : input
  const tail = suffixMatch && suffixMatch[2] ? suffixMatch[2] : ''

  let rel = normalizeSlashes(pathPart)
  if (baseRoot !== '/' && rel.startsWith(baseRoot)) {
    rel = rel.slice(baseRoot.length)
  } else {
    rel = rel.replace(/^\/+/, '')
  }

  if (!i18nCfg?.enable) {
    return `${baseRoot}${rel}${tail}`.replace(/\/{2,}/g, '/')
  }

  const prefix = localePrefix(lang, i18nCfg)
  if (!prefix) {
    return `${baseRoot}${rel}${tail}`.replace(/\/{2,}/g, '/')
  }

  if (hasAnyLocalePrefix(rel, i18nCfg)) {
    return `${baseRoot}${rel}${tail}`.replace(/\/{2,}/g, '/')
  }

  return `${baseRoot}${prefix}${rel}${tail}`.replace(/\/{2,}/g, '/')
}

const resolveLocaleTheme = (baseTheme, lang, i18nCfg) => {
  if (!i18nCfg?.enable || !baseTheme) return baseTheme
  const entry = getLocaleEntry(lang, i18nCfg)
  if (!entry || !Object.keys(entry.themeOverrides).length) return baseTheme
  return deepMergeClone(baseTheme, entry.themeOverrides)
}

const resolveLocaleConfig = (baseConfig, lang, i18nCfg) => {
  if (!i18nCfg?.enable || !baseConfig) return baseConfig
  const entry = getLocaleEntry(lang, i18nCfg)
  if (!entry) return baseConfig
  const overrides = { ...entry.siteOverrides, language: entry.code }
  return Object.assign(Object.create(baseConfig), overrides)
}

const findBaseDictKey = (origData, code) => {
  if (!origData) return null
  if (Object.prototype.hasOwnProperty.call(origData, code)) return code
  const lower = code.toLowerCase()
  for (const key of Object.keys(origData)) {
    if (key.toLowerCase() === lower) return key
  }
  const primary = lower.split(/[-_]/)[0]
  if (primary) {
    for (const key of Object.keys(origData)) {
      if (key.toLowerCase() === primary) return key
    }
  }
  return Object.prototype.hasOwnProperty.call(origData, 'default') ? 'default' : null
}

const applyUiOverrides = (hexo, i18nCfg) => {
  const themeI18n = hexo?.theme?.i18n
  if (!themeI18n || !themeI18n.data) return

  if (!hexo._dragonflyOrigI18nData) {
    const snap = {}
    for (const [k, v] of Object.entries(themeI18n.data)) {
      snap[k] = isPlainObject(v) ? { ...v } : v
    }
    hexo._dragonflyOrigI18nData = snap
  }

  // 每次构建先还原原始语言包，保证热重载与关闭开关时无残留
  const restored = {}
  for (const [k, v] of Object.entries(hexo._dragonflyOrigI18nData)) {
    restored[k] = isPlainObject(v) ? { ...v } : v
  }
  themeI18n.data = restored

  if (!i18nCfg?.enable) return

  for (const locale of i18nCfg.locales) {
    const baseKey = findBaseDictKey(hexo._dragonflyOrigI18nData, locale.code)
    const baseDict = baseKey ? { ...hexo._dragonflyOrigI18nData[baseKey] } : {}
    const overrides = locale.ui ? flattenDict(locale.ui) : {}
    themeI18n.data[locale.code] = Object.assign(baseDict, overrides)
  }
}

const getLocaleSearchPath = (basePath, lang, i18nCfg) => {
  const clean = String(basePath || 'search.json').replace(/^\/+/, '') || 'search.json'
  if (!i18nCfg?.enable) return clean
  const entry = getLocaleEntry(lang, i18nCfg)
  if (!entry || !entry.prefix) return clean
  const safePrefix = entry.prefix.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase()
  if (/\.json$/i.test(clean)) {
    return clean.replace(/\.json$/i, `.${safePrefix}.json`)
  }
  return `${clean}.${safePrefix}`
}

const createQueryCollection = (sourceCollection, items) => {
  if (sourceCollection && typeof sourceCollection.constructor === 'function' && Array.isArray(sourceCollection.data)) {
    return new sourceCollection.constructor(items)
  }
  const arr = items.slice()
  const wrap = list => {
    const col = list.slice()
    col.data = col
    col.toArray = () => col.slice()
    col.each = fn => { col.forEach(fn); return col }
    col.sort = (field, order = 1) => {
      if (typeof field === 'function') return wrap(col.slice().sort(field))
      let key = String(field || 'date')
      let dir = order === -1 || order === 'desc' ? -1 : 1
      if (key.startsWith('-')) {
        key = key.slice(1)
        dir = -1
      }
      return wrap(col.slice().sort((a, b) => {
        const va = a?.[key]?.valueOf ? a[key].valueOf() : a?.[key]
        const vb = b?.[key]?.valueOf ? b[key].valueOf() : b?.[key]
        if (va < vb) return -dir
        if (va > vb) return dir
        return 0
      }))
    }
    col.limit = n => wrap(col.slice(0, n))
    col.random = () => wrap(col.slice().sort(() => Math.random() - 0.5))
    col.find = query => {
      if (!query || typeof query !== 'object') return wrap(col)
      return wrap(col.filter(item => {
        for (const [k, cond] of Object.entries(query)) {
          if (isPlainObject(cond) && '$exists' in cond) {
            const exists = item?.[k] !== undefined && item?.[k] !== null
            if (Boolean(cond.$exists) !== exists) return false
          } else if (item?.[k] !== cond) {
            return false
          }
        }
        return true
      }))
    }
    return col
  }
  return wrap(arr)
}

const paginate = (base, posts, options = {}) => {
  const perPage = options.perPage != null ? Number(options.perPage) : 10
  const format = options.format || 'page/%d/'
  const layout = options.layout || ['index', 'archive']
  const extraData = options.data || {}
  const list = toArray(posts)
  const cleanBase = base ? (base.endsWith('/') ? base : `${base}/`) : ''
  const formatUrl = pageNum => (pageNum <= 1 ? cleanBase : `${cleanBase}${format.replace('%d', String(pageNum))}`)

  const makeSlice = sliceItems => createQueryCollection(posts, sliceItems)

  if (!perPage || perPage <= 0 || list.length <= perPage) {
    return [{
      path: cleanBase,
      layout,
      data: {
        ...extraData,
        base: cleanBase,
        total: 1,
        current: 1,
        current_url: cleanBase,
        posts: makeSlice(list),
        prev: 0,
        prev_link: '',
        next: 0,
        next_link: ''
      }
    }]
  }

  const total = Math.ceil(list.length / perPage)
  const pages = []
  for (let i = 1; i <= total; i++) {
    const slice = list.slice((i - 1) * perPage, i * perPage)
    const currentUrl = formatUrl(i)
    pages.push({
      path: currentUrl,
      layout,
      data: {
        ...extraData,
        base: cleanBase,
        total,
        current: i,
        current_url: currentUrl,
        posts: makeSlice(slice),
        prev: i > 1 ? i - 1 : 0,
        prev_link: i > 1 ? formatUrl(i - 1) : '',
        next: i < total ? i + 1 : 0,
        next_link: i < total ? formatUrl(i + 1) : ''
      }
    })
  }
  return pages
}

const buildLocaleTaxonomy = (origTaxonomy, localePostPaths, prefix, origPostsQuery) => {
  const items = []
  for (const tax of toArray(origTaxonomy)) {
    const matchedPosts = toArray(tax.posts).filter(p => p && localePostPaths.has(p.path))
    if (!matchedPosts.length) continue
    const cleanPath = normalizeSlashes(tax.path || '').replace(/^\/+/, '')
    const localizedPath = prefix && !cleanPath.toLowerCase().startsWith(prefix.toLowerCase())
      ? `${prefix}${cleanPath}`
      : cleanPath
    const postsQuery = createQueryCollection(tax.posts || origPostsQuery, matchedPosts)
    items.push(Object.create(tax, {
      path: { value: localizedPath, enumerable: true, configurable: true },
      posts: { value: postsQuery, enumerable: true, configurable: true },
      length: { value: matchedPosts.length, enumerable: true, configurable: true }
    }))
  }
  return createQueryCollection(origTaxonomy, items)
}

const buildLocaleIndex = ({ posts, pages, categories, tags, i18nCfg, config = {} }) => {
  const allPosts = toArray(posts)
  const allPages = toArray(pages)

  const postsByLang = new Map()
  const postPathsByLang = new Map()
  const pagesByLang = new Map()
  const translationsByKey = new Map()
  const pageTranslationsByKey = new Map()

  for (const locale of i18nCfg.locales) {
    postsByLang.set(locale.code, [])
    postPathsByLang.set(locale.code, new Set())
    pagesByLang.set(locale.code, [])
  }

  for (const post of allPosts) {
    if (!post) continue
    const lang = matchLocaleCode(post.lang, i18nCfg) || detectDocLocale(post, i18nCfg).lang
    const targetLang = postsByLang.has(lang) ? lang : i18nCfg.defaultLang
    postsByLang.get(targetLang).push(post)
    if (post.path) postPathsByLang.get(targetLang).add(post.path)

    const key = post.translation_key || resolveTranslationKey(post, i18nCfg)
    if (key) {
      if (!translationsByKey.has(key)) translationsByKey.set(key, new Map())
      translationsByKey.get(key).set(targetLang, post)
    }
  }

  for (const page of allPages) {
    if (!page) continue
    const lang = matchLocaleCode(page.lang, i18nCfg) || detectDocLocale(page, i18nCfg).lang
    const targetLang = pagesByLang.has(lang) ? lang : i18nCfg.defaultLang
    pagesByLang.get(targetLang).push(page)

    const key = page.translation_key || resolveTranslationKey(page, i18nCfg)
    if (key) {
      if (!pageTranslationsByKey.has(key)) pageTranslationsByKey.set(key, new Map())
      const normPath = normalizePageLocalePath(page, i18nCfg) || page.path
      const entryPage = normPath && normPath !== page.path
        ? Object.create(page, { path: { value: normPath, enumerable: true, configurable: true } })
        : page
      pageTranslationsByKey.get(key).set(targetLang, entryPage)
    }
  }

  const localeData = new Map()
  const defaultPosts = postsByLang.get(i18nCfg.defaultLang) || []

  for (const locale of i18nCfg.locales) {
    const langPosts = postsByLang.get(locale.code) || []
    const langPostPaths = postPathsByLang.get(locale.code) || new Set()
    const prefix = localePrefix(locale.code, i18nCfg)

    // fallback_posts: 若当前语言开启，将尚未翻译的默认语言文章附入首页列表
    let homePostList = langPosts
    if (locale.fallbackPosts && !locale.isDefault && defaultPosts.length) {
      const translatedKeys = new Set(
        langPosts.map(p => p.translation_key || resolveTranslationKey(p, i18nCfg)).filter(Boolean)
      )
      const extras = []
      for (const defPost of defaultPosts) {
        const key = defPost.translation_key || resolveTranslationKey(defPost, i18nCfg)
        if (key && translatedKeys.has(key)) continue
        extras.push(Object.create(defPost, {
          _i18n_fallback: { value: true, enumerable: true, configurable: true },
          _i18n_source_lang: { value: i18nCfg.defaultLang, enumerable: true, configurable: true }
        }))
      }
      if (extras.length) {
        homePostList = langPosts.concat(extras)
      }
    }

    const postsQuery = createQueryCollection(posts, langPosts)
    const homePostsQuery = createQueryCollection(posts, homePostList)
    const categoriesQuery = buildLocaleTaxonomy(categories, langPostPaths, prefix, posts)
    const tagsQuery = buildLocaleTaxonomy(tags, langPostPaths, prefix, posts)

    const categoryMap = new Map()
    for (const cat of toArray(categoriesQuery)) {
      categoryMap.set(cat.name, cat)
    }
    const tagMap = new Map()
    for (const tag of toArray(tagsQuery)) {
      tagMap.set(tag.name, tag)
    }

    const archiveYears = new Set()
    const archiveMonths = new Set()
    for (const p of langPosts) {
      if (!p?.date) continue
      const y = typeof p.date.year === 'function' ? p.date.year() : new Date(p.date).getFullYear()
      const m = typeof p.date.month === 'function' ? p.date.month() + 1 : new Date(p.date).getMonth() + 1
      archiveYears.add(String(y))
      archiveMonths.add(`${y}-${m}`)
    }

    localeData.set(locale.code, {
      locale,
      posts: postsQuery,
      homePosts: homePostsQuery,
      pages: pagesByLang.get(locale.code) || [],
      categories: categoriesQuery,
      tags: tagsQuery,
      categoryMap,
      tagMap,
      archiveYears,
      archiveMonths
    })
  }

  return {
    config: i18nCfg,
    localeData,
    translationsByKey,
    pageTranslationsByKey,
    fallbackPostPaths: new Map()
  }
}

const buildFullUrl = (siteUrl, relUrl) => {
  if (!siteUrl) return relUrl
  const pathStr = relUrl.startsWith('/') ? relUrl : `/${relUrl}`
  try {
    const parsed = new URL(String(siteUrl))
    const sitePath = parsed.pathname.replace(/\/+$/, '')
    if (sitePath && sitePath !== '/' && (pathStr === sitePath || pathStr.startsWith(`${sitePath}/`))) {
      return `${parsed.origin}${pathStr}`
    }
    return `${parsed.origin}${sitePath}${pathStr}`
  } catch {
    const base = String(siteUrl).replace(/\/+$/, '')
    return `${base}${pathStr}`
  }
}

const formatDocUrl = (docPath, root = '/') => {
  const baseRoot = normalizeRoot(root)
  const rel = normalizeSlashes(docPath || '')
    .replace(/^\/+/, '')
    .replace(/(?:^|\/)index\.html$/i, match => (match.startsWith('/') ? '/' : ''))
  return `${baseRoot}${rel}`.replace(/\/{2,}/g, '/')
}

const getPageTranslations = (page, index, hexoConfig = {}) => {
  if (!index?.config?.enable) return []
  const i18nCfg = index.config
  const root = hexoConfig?.root || '/'
  const siteUrl = hexoConfig?.url || ''
  const archiveDir = trimSlashes(hexoConfig?.archive_dir || 'archives')
  const tagDir = trimSlashes(hexoConfig?.tag_dir || 'tags')
  const categoryDir = trimSlashes(hexoConfig?.category_dir || 'categories')
  const currentLang = matchLocaleCode(page?.lang, i18nCfg) || i18nCfg.defaultLang

  const isPost = Boolean(page?.__post || page?.layout === 'post')
  const isHome = Boolean(page?.__index)
  const isArchive = Boolean(page?.archive)
  const isCategory = Boolean(page?.category)
  const isTag = Boolean(page?.tag)
  const isCategoriesOverview = page?.type === 'categories'
  const isTagsOverview = page?.type === 'tags'

  const transKey = page?.translation_key || resolveTranslationKey(page, i18nCfg)
  const postTransMap = isPost && transKey ? index.translationsByKey.get(transKey) : null
  const pageTransMap = !isPost && transKey ? index.pageTranslationsByKey.get(transKey) : null
  const fallbackMap = isPost && transKey ? index.fallbackPostPaths?.get(transKey) : null

  const items = []
  for (const locale of i18nCfg.locales) {
    const active = locale.code === currentLang
    const data = index.localeData.get(locale.code)
    const homeUrl = localeUrl('/', locale.code, i18nCfg, root)

    let available = false
    let url = homeUrl
    let isFallback = false

    if (active && page?.path != null) {
      available = true
      url = formatDocUrl(page.path, root)
    } else if (isHome) {
      available = true
      url = homeUrl
    } else if (isArchive) {
      if (data && data.posts.length > 0) {
        available = true
        if (page.year && page.month && data.archiveMonths.has(`${page.year}-${page.month}`)) {
          const mm = String(page.month).padStart(2, '0')
          url = localeUrl(`/${archiveDir}/${page.year}/${mm}/`, locale.code, i18nCfg, root)
        } else if (page.year && data.archiveYears.has(String(page.year))) {
          url = localeUrl(`/${archiveDir}/${page.year}/`, locale.code, i18nCfg, root)
        } else {
          url = localeUrl(`/${archiveDir}/`, locale.code, i18nCfg, root)
        }
      } else {
        isFallback = true
      }
    } else if (isCategory) {
      const cat = data?.categoryMap.get(page.category)
      if (cat) {
        available = true
        url = formatDocUrl(cat.path, root)
      } else {
        isFallback = true
      }
    } else if (isTag) {
      const tag = data?.tagMap.get(page.tag)
      if (tag) {
        available = true
        url = formatDocUrl(tag.path, root)
      } else {
        isFallback = true
      }
    } else if (isCategoriesOverview) {
      available = true
      url = localeUrl(`/${categoryDir}/`, locale.code, i18nCfg, root)
    } else if (isTagsOverview) {
      available = true
      url = localeUrl(`/${tagDir}/`, locale.code, i18nCfg, root)
    } else if (isPost) {
      const targetDoc = postTransMap?.get(locale.code)
      if (targetDoc) {
        available = true
        url = formatDocUrl(targetDoc.path, root)
      } else if (i18nCfg.missingTranslation === 'fallback_notice' && fallbackMap?.has(locale.code)) {
        available = false
        isFallback = true
        url = formatDocUrl(fallbackMap.get(locale.code), root)
      } else {
        isFallback = true
      }
    } else if (pageTransMap?.has(locale.code)) {
      available = true
      url = formatDocUrl(pageTransMap.get(locale.code).path, root)
    } else {
      isFallback = true
    }

    items.push({
      lang: locale.code,
      label: locale.label,
      hreflang: locale.hreflang,
      url,
      fullUrl: buildFullUrl(siteUrl, url),
      active,
      available,
      isDefault: locale.isDefault,
      isFallback
    })
  }

  return items
}

const getSwitcherLocales = (page, index, hexoConfig = {}) => {
  const all = getPageTranslations(page, index, hexoConfig)
  if (!all.length) return []
  const mode = index?.config?.missingTranslation || 'home'
  if (mode === 'hide') {
    return all.filter(item => item.active || item.available)
  }
  return all
}

const getHreflangLinks = (page, index, hexoConfig = {}) => {
  if (page?._i18n_fallback) return []
  const all = getPageTranslations(page, index, hexoConfig)
  const available = all.filter(item => item.available)
  if (available.length < 2) return []
  const defaultItem = available.find(item => item.isDefault) || available[0]
  const links = available.map(item => ({ hreflang: item.hreflang, href: item.fullUrl }))
  links.push({ hreflang: 'x-default', href: defaultItem.fullUrl })
  return links
}

module.exports = {
  isI18nEnabled,
  normalizeI18nConfig,
  matchLocaleCode,
  getLocaleEntry,
  localePrefix,
  detectDocLocale,
  resolveTranslationKey,
  applyPostPermalinkLocale,
  normalizePageLocalePath,
  localeUrl,
  resolveLocaleTheme,
  resolveLocaleConfig,
  applyUiOverrides,
  getLocaleSearchPath,
  createQueryCollection,
  paginate,
  buildLocaleIndex,
  getPageTranslations,
  getSwitcherLocales,
  getHreflangLinks
}
