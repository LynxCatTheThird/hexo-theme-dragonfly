// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { escapeHTML } = require('hexo-util')
const {
  isI18nEnabled,
  localePrefix,
  localeUrl,
  normalizePageLocalePath,
  detectDocLocale,
  paginate,
  createQueryCollection,
  resolveTranslationKey
} = require('../common/i18n')

const fmtNum = num => String(num).padStart(2, '0')

const trimSlashes = value => String(value || '').trim().replace(/^\/+|\/+$/g, '')

function generateI18nIndex (locals) {
  const index = locals?.dragonfly_i18n
  if (!index?.config?.enable) return []
  const config = this.config || {}
  const idxCfg = config.index_generator || {}
  const orderBy = idxCfg.order_by || '-date'
  const perPage = idxCfg.per_page != null ? idxCfg.per_page : (config.per_page != null ? config.per_page : 10)
  const paginationDir = idxCfg.pagination_dir || config.pagination_dir || 'page'
  const baseSubPath = trimSlashes(idxCfg.path || '')
  const layout = idxCfg.layout || ['index', 'archive']

  const routes = []
  for (const locale of index.config.locales) {
    const data = index.localeData.get(locale.code)
    const rawPosts = data ? data.homePosts : createQueryCollection(null, [])
    const sorted = typeof rawPosts.sort === 'function' ? rawPosts.sort(orderBy) : rawPosts
    if (Array.isArray(sorted.data)) {
      sorted.data.sort((a, b) => (b.sticky || b.top || 0) - (a.sticky || a.top || 0))
    }

    const prefix = localePrefix(locale.code, index.config)
    const basePath = baseSubPath ? `${prefix}${baseSubPath}/` : prefix

    routes.push(...paginate(basePath, sorted, {
      perPage,
      layout,
      format: `${paginationDir}/%d/`,
      data: {
        __index: true,
        lang: locale.code
      }
    }))
  }

  return routes
}

function generateI18nArchive (locals) {
  const index = locals?.dragonfly_i18n
  if (!index?.config?.enable) return []
  const config = this.config || {}
  const archCfg = config.archive_generator || {}
  const archiveDir = trimSlashes(config.archive_dir || 'archives')
  const paginationDir = config.pagination_dir || 'page'
  const orderBy = archCfg.order_by || '-date'
  const perPage = archCfg.per_page != null ? archCfg.per_page : (config.per_page != null ? config.per_page : 10)
  const yearly = archCfg.yearly !== false
  const monthly = archCfg.monthly !== false
  const daily = Boolean(archCfg.daily)

  const result = []

  for (const locale of index.config.locales) {
    const data = index.localeData.get(locale.code)
    const localePosts = data?.posts
    if (!localePosts || !localePosts.length) continue

    const allPosts = typeof localePosts.sort === 'function' ? localePosts.sort(orderBy) : localePosts
    const prefix = localePrefix(locale.code, index.config)
    const baseArchiveDir = `${prefix}${archiveDir}/`

    const emit = (path, posts, extra = {}) => {
      result.push(...paginate(path, posts, {
        perPage,
        layout: ['archive', 'index'],
        format: `${paginationDir}/%d/`,
        data: {
          ...extra,
          archive: true,
          lang: locale.code
        }
      }))
    }

    emit(baseArchiveDir, allPosts)
    if (!yearly) continue

    const byYear = Object.create(null)
    allPosts.forEach(post => {
      const date = post.date
      if (!date) return
      const year = typeof date.year === 'function' ? date.year() : new Date(date).getFullYear()
      const month = (typeof date.month === 'function' ? date.month() : new Date(date).getMonth()) + 1
      if (!byYear[year]) {
        byYear[year] = Array.from({ length: 13 }, () => [])
      }
      byYear[year][0].push(post)
      byYear[year][month].push(post)
      if (daily) {
        const day = typeof date.date === 'function' ? date.date() : new Date(date).getDate()
        if (!byYear[year][month].day) byYear[year][month].day = Object.create(null)
        if (!byYear[year][month].day[day]) byYear[year][month].day[day] = []
        byYear[year][month].day[day].push(post)
      }
    })

    for (const yearKey of Object.keys(byYear)) {
      const year = Number(yearKey)
      const buckets = byYear[yearKey]
      if (!buckets[0].length) continue
      const yearUrl = `${baseArchiveDir}${year}/`
      emit(yearUrl, createQueryCollection(allPosts, buckets[0]), { year })

      if (!monthly && !daily) continue
      for (let month = 1; month <= 12; month++) {
        const monthPosts = buckets[month]
        if (!monthPosts.length) continue
        if (monthly) {
          emit(`${yearUrl}${fmtNum(month)}/`, createQueryCollection(allPosts, monthPosts), { year, month })
        }
        if (!daily || !monthPosts.day) continue
        for (let day = 1; day <= 31; day++) {
          const dayPosts = monthPosts.day[day]
          if (!dayPosts || !dayPosts.length) continue
          emit(`${yearUrl}${fmtNum(month)}/${fmtNum(day)}/`, createQueryCollection(allPosts, dayPosts), { year, month, day })
        }
      }
    }
  }

  return result
}

function generateI18nCategory (locals) {
  const index = locals?.dragonfly_i18n
  if (!index?.config?.enable) return []
  const config = this.config || {}
  const catCfg = config.category_generator || {}
  const perPage = catCfg.per_page != null ? catCfg.per_page : (config.per_page != null ? config.per_page : 10)
  const paginationDir = config.pagination_dir || 'page'
  const orderBy = catCfg.order_by || '-date'

  const result = []
  for (const locale of index.config.locales) {
    const data = index.localeData.get(locale.code)
    if (!data?.categories?.length) continue
    data.categories.forEach(category => {
      if (!category.length) return
      const posts = typeof category.posts.sort === 'function' ? category.posts.sort(orderBy) : category.posts
      result.push(...paginate(category.path, posts, {
        perPage,
        layout: ['category', 'archive', 'index'],
        format: `${paginationDir}/%d/`,
        data: {
          category: category.name,
          lang: locale.code
        }
      }))
    })
  }
  return result
}

function generateI18nTag (locals) {
  const index = locals?.dragonfly_i18n
  if (!index?.config?.enable) return []
  const config = this.config || {}
  const tagCfg = config.tag_generator || {}
  const perPage = tagCfg.per_page != null ? tagCfg.per_page : (config.per_page != null ? config.per_page : 10)
  const paginationDir = config.pagination_dir || 'page'
  const orderBy = tagCfg.order_by || '-date'

  const result = []
  for (const locale of index.config.locales) {
    const data = index.localeData.get(locale.code)
    if (!data?.tags?.length) continue
    data.tags.forEach(tag => {
      if (!tag.length) return
      const posts = typeof tag.posts.sort === 'function' ? tag.posts.sort(orderBy) : tag.posts
      result.push(...paginate(tag.path, posts, {
        perPage,
        layout: ['tag', 'archive', 'index'],
        format: `${paginationDir}/%d/`,
        data: {
          tag: tag.name,
          lang: locale.code
        }
      }))
    })
  }
  return result
}

function generateI18nExtras (locals) {
  const index = locals?.dragonfly_i18n
  if (!index?.config?.enable) return []
  const i18nCfg = index.config
  const config = this.config || {}
  const root = config.root || '/'
  const routes = []

  // 1. prefix_default_locale: true 时在根路径生成重定向页，避免访问根域名出现 404
  if (i18nCfg.prefixDefault) {
    const targetUrl = localeUrl('/', i18nCfg.defaultLang, i18nCfg, root)
    const safeTarget = escapeHTML(targetUrl)
    routes.push({
      path: 'index.html',
      data: `<!DOCTYPE html><html lang="${escapeHTML(i18nCfg.defaultLang)}"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${safeTarget}"><link rel="canonical" href="${safeTarget}"><title>Redirecting...</title><script>window.location.replace(${JSON.stringify(targetUrl)})</script></head><body><a href="${safeTarget}">${safeTarget}</a></body></html>`
    })
  }

  // 2. 自动为缺少独立 categories / tags 总览页的语言克隆总览路由（用户手动创建时优先使用用户页面）
  const existingPagePaths = new Set()
  const templateOverviews = Object.create(null)
  const allPages = locals?.pages ? (typeof locals.pages.toArray === 'function' ? locals.pages.toArray() : Array.from(locals.pages)) : []
  for (const p of allPages) {
    if (!p?.path) continue
    const norm = String(p.path).replace(/^\/+/, '').replace(/index\.html$/i, '')
    existingPagePaths.add(norm)
    if ((p.type === 'categories' || p.type === 'tags') && !templateOverviews[p.type]) {
      if (p.lang === i18nCfg.defaultLang) templateOverviews[p.type] = p
    }
  }
  for (const p of allPages) {
    if ((p.type === 'categories' || p.type === 'tags') && !templateOverviews[p.type]) {
      templateOverviews[p.type] = p
    }
  }

  const overviewDirs = {
    categories: trimSlashes(config.category_dir || 'categories'),
    tags: trimSlashes(config.tag_dir || 'tags')
  }

  for (const [type, tplPage] of Object.entries(templateOverviews)) {
    if (!tplPage) continue
    const dir = overviewDirs[type]
    const i18nTitleKey = type === 'tags' ? 'aside.tags' : 'aside.categories'
    for (const locale of i18nCfg.locales) {
      const prefix = localePrefix(locale.code, i18nCfg)
      const targetDir = `${prefix}${dir}/`
      if (existingPagePaths.has(targetDir)) continue
      const localizedTitle = this.theme?.i18n?._p
        ? this.theme.i18n._p([locale.code, 'default'])(i18nTitleKey)
        : (tplPage.title || '')
      const cloned = Object.create(tplPage, {
        path: { value: `${targetDir}index.html`, enumerable: true, configurable: true },
        lang: { value: locale.code, enumerable: true, configurable: true },
        title: { value: localizedTitle, enumerable: true, configurable: true },
        __page: { value: true, enumerable: true, configurable: true }
      })
      routes.push({
        path: `${targetDir}index.html`,
        layout: ['page', 'post', 'index'],
        data: cloned
      })
    }
  }

  // 3. missing_translation: fallback_notice 模式下为未翻译文章生成带提示横幅的回退页面
  if (i18nCfg.missingTranslation === 'fallback_notice') {
    const defaultData = index.localeData.get(i18nCfg.defaultLang)
    const defaultPosts = defaultData?.posts ? defaultData.posts.toArray() : []
    const defaultPrefix = localePrefix(i18nCfg.defaultLang, i18nCfg)

    for (const post of defaultPosts) {
      if (!post?.path || post._hidden || post.hidden) continue
      const key = post.translation_key || resolveTranslationKey(post, i18nCfg)
      if (!key) continue
      const transMap = index.translationsByKey.get(key)
      let baseRelPath = String(post.path).replace(/^\/+/, '')
      if (defaultPrefix && baseRelPath.toLowerCase().startsWith(defaultPrefix.toLowerCase())) {
        baseRelPath = baseRelPath.slice(defaultPrefix.length)
      }

      for (const locale of i18nCfg.locales) {
        if (locale.code === i18nCfg.defaultLang) continue
        if (transMap?.has(locale.code)) continue
        const targetPrefix = localePrefix(locale.code, i18nCfg)
        if (!targetPrefix) continue
        const fallbackPath = `${targetPrefix}${baseRelPath}`

        if (!index.fallbackPostPaths.has(key)) index.fallbackPostPaths.set(key, new Map())
        index.fallbackPostPaths.get(key).set(locale.code, fallbackPath)

        const fallbackPost = Object.create(post, {
          path: { value: fallbackPath, enumerable: true, configurable: true },
          lang: { value: locale.code, enumerable: true, configurable: true },
          _i18n_fallback: { value: true, enumerable: true, configurable: true },
          _i18n_source_lang: { value: i18nCfg.defaultLang, enumerable: true, configurable: true },
          _i18n_canonical_path: { value: post.path, enumerable: true, configurable: true },
          __post: { value: true, enumerable: true, configurable: true }
        })
        const layouts = ['post', 'page', 'index']
        if (post.layout && post.layout !== 'post') layouts.unshift(post.layout)
        routes.push({
          path: fallbackPath,
          layout: layouts,
          data: fallbackPost
        })
      }
    }
  }

  return routes
}

function generateI18nPage (locals) {
  const index = locals?.dragonfly_i18n
  if (!index?.config?.enable) return []
  const i18nCfg = index.config
  const pages = locals?.pages ? (typeof locals.pages.toArray === 'function' ? locals.pages.toArray() : Array.from(locals.pages)) : []
  return pages.map(page => {
    const detected = detectDocLocale(page, i18nCfg)
    const outPath = normalizePageLocalePath(page, i18nCfg) || page.path
    const layout = page.layout
    if (!layout || layout === 'false' || layout === 'off') {
      return { path: outPath, data: page.content }
    }
    const layouts = ['page', 'post', 'index']
    if (layout !== 'page') layouts.unshift(layout)
    const localizedPage = outPath !== page.path || !page.lang
      ? Object.create(page, {
        path: { value: outPath, enumerable: true, configurable: true },
        lang: { value: detected.lang, enumerable: true, configurable: true },
        __page: { value: true, enumerable: true, configurable: true }
      })
      : Object.assign(page, { __page: true })
    return {
      path: outPath,
      layout: layouts,
      data: localizedPage
    }
  })
}

const I18N_GENERATORS = {
  index: generateI18nIndex,
  archive: generateI18nArchive,
  category: generateI18nCategory,
  tag: generateI18nTag,
  page: generateI18nPage
}

function syncI18nGenerators (hexo) {
  if (!hexo?.extend?.generator) return
  const enabled = isI18nEnabled(hexo.theme?.config)
  if (!hexo._dragonflyOrigGenerators) {
    hexo._dragonflyOrigGenerators = Object.create(null)
  }

  for (const [name, fn] of Object.entries(I18N_GENERATORS)) {
    const existing = hexo.extend.generator.get(name)
    if (enabled) {
      if (existing && existing !== fn && !hexo._dragonflyOrigGenerators[name]) {
        hexo._dragonflyOrigGenerators[name] = existing
      }
      hexo.extend.generator.register(name, fn)
    } else if (hexo._dragonflyOrigGenerators[name]) {
      hexo.extend.generator.register(name, hexo._dragonflyOrigGenerators[name])
      delete hexo._dragonflyOrigGenerators[name]
    }
  }
}

if (typeof hexo !== 'undefined' && hexo?.extend?.filter && hexo?.extend?.generator) {
  // priority 9：在 i18n 索引就绪 (8) 之后按需切换列表生成器
  hexo.extend.filter.register('before_generate', () => syncI18nGenerators(hexo), 9)
  hexo.extend.generator.register('dragonfly_i18n_extras', generateI18nExtras)
}

module.exports = {
  generateI18nIndex,
  generateI18nArchive,
  generateI18nCategory,
  generateI18nTag,
  generateI18nExtras,
  syncI18nGenerators
}
