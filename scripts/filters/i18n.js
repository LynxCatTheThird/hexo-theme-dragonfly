// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const {
  isI18nEnabled,
  normalizeI18nConfig,
  detectDocLocale,
  resolveTranslationKey,
  applyPostPermalinkLocale,
  normalizePageLocalePath,
  resolveLocaleTheme,
  resolveLocaleConfig,
  applyUiOverrides,
  buildLocaleIndex,
  matchLocaleCode,
  getLocaleEntry
} = require('../common/i18n')

function tagCollectionWithLocale (collection, i18nCfg, normalizePath = false) {
  if (!collection || typeof collection.forEach !== 'function') return
  collection.forEach(doc => {
    if (!doc) return
    const detected = detectDocLocale(doc, i18nCfg)
    if (detected.source !== 'frontmatter') {
      doc._i18n_auto = true
    } else if (doc._i18n_auto) {
      delete doc._i18n_auto
    }
    doc.lang = detected.lang
    const key = resolveTranslationKey(doc, i18nCfg, detected)
    if (key) doc.translation_key = key

    if (normalizePath && doc.path) {
      if (!doc._dragonfly_orig_path) doc._dragonfly_orig_path = doc.path
      const normalized = normalizePageLocalePath({ ...doc, path: doc._dragonfly_orig_path }, i18nCfg)
      if (normalized && normalized !== doc.path) {
        doc.path = normalized
      }
    }
  })
}

function resetTaggedPaths (collection) {
  if (!collection || typeof collection.forEach !== 'function') return
  collection.forEach(doc => {
    if (!doc) return
    if (doc._dragonfly_orig_path) {
      doc.path = doc._dragonfly_orig_path
      delete doc._dragonfly_orig_path
    }
    if (doc._i18n_auto) {
      delete doc.lang
      delete doc._i18n_auto
    }
  })
}

function getRuntimeI18nConfig (hexo) {
  const themeConfig = hexo?.theme?.config
  if (!isI18nEnabled(themeConfig)) return null
  if (hexo._dragonflyI18nCache && hexo._dragonflyI18nCache.raw === themeConfig.i18n) {
    return hexo._dragonflyI18nCache.cfg
  }
  const cfg = normalizeI18nConfig(themeConfig, hexo.config)
  hexo._dragonflyI18nCache = { raw: themeConfig.i18n, cfg }
  return cfg
}

function prepareI18nDocuments (hexo) {
  const i18nCfg = normalizeI18nConfig(hexo.theme?.config, hexo.config)
  hexo._dragonflyI18nCache = { raw: hexo.theme?.config?.i18n, cfg: i18nCfg }

  applyUiOverrides(hexo, i18nCfg)

  const posts = hexo.locals?.get ? hexo.locals.get('posts') : null
  const pages = hexo.locals?.get ? hexo.locals.get('pages') : null

  if (!i18nCfg.enable) {
    resetTaggedPaths(posts)
    resetTaggedPaths(pages)
    hexo._dragonflyI18nThemeCache = null
    hexo._dragonflyI18nConfigCache = null
    return
  }

  tagCollectionWithLocale(posts, i18nCfg, false)
  tagCollectionWithLocale(pages, i18nCfg, true)
  hexo._dragonflyI18nThemeCache = new Map()
  hexo._dragonflyI18nConfigCache = new Map()
}

function buildI18nLocalsIndex (hexo) {
  const i18nCfg = getRuntimeI18nConfig(hexo)
  if (!i18nCfg) {
    hexo.locals.set('dragonfly_i18n', () => null)
    return
  }

  const posts = hexo.locals.get('posts')
  const pages = hexo.locals.get('pages')
  const categories = hexo.locals.get('categories')
  const tags = hexo.locals.get('tags')

  const index = buildLocaleIndex({
    posts,
    pages,
    categories,
    tags,
    i18nCfg,
    config: hexo.config
  })

  hexo.locals.set('dragonfly_i18n', () => index)
}

function ensurePageLocale (locals, hexo) {
  const i18nCfg = getRuntimeI18nConfig(hexo)
  if (!i18nCfg || !locals?.page) return locals

  const page = locals.page
  const rawLang = page.lang || page.language
  let resolved = matchLocaleCode(rawLang, i18nCfg)

  if (!resolved && page.source) {
    const detected = detectDocLocale(page, i18nCfg)
    if (detected.source !== 'default') {
      resolved = matchLocaleCode(detected.lang, i18nCfg) || detected.lang
    }
  }

  if (!resolved && locals.path) {
    const firstSeg = String(locals.path).replace(/^\/+/, '').split('/')[0]
    resolved = matchLocaleCode(firstSeg, i18nCfg)
  }

  page.lang = resolved || (rawLang && String(rawLang).trim()) || i18nCfg.defaultLang
  if (!page.translation_key && page.source) {
    const key = resolveTranslationKey(page, i18nCfg)
    if (key) page.translation_key = key
  }
  return locals
}

function scopeTemplateLocals (locals, hexo) {
  const i18nCfg = getRuntimeI18nConfig(hexo)
  if (!i18nCfg || !locals?.page) return locals

  const lang = matchLocaleCode(locals.page.lang, i18nCfg) || i18nCfg.defaultLang
  const entry = getLocaleEntry(lang, i18nCfg)
  const effectiveLang = entry ? entry.code : i18nCfg.defaultLang

  // 1. 按语言合并主题配置覆盖（同一构建内按语言缓存）
  if (!hexo._dragonflyI18nThemeCache) hexo._dragonflyI18nThemeCache = new Map()
  let scopedTheme = hexo._dragonflyI18nThemeCache.get(effectiveLang)
  if (!scopedTheme) {
    scopedTheme = resolveLocaleTheme(locals.theme, effectiveLang, i18nCfg)
    hexo._dragonflyI18nThemeCache.set(effectiveLang, scopedTheme)
  }
  locals.theme = scopedTheme

  // 2. 按语言合并站点元信息覆盖（title / subtitle / description / author / language）
  if (!hexo._dragonflyI18nConfigCache) hexo._dragonflyI18nConfigCache = new Map()
  let scopedConfig = hexo._dragonflyI18nConfigCache.get(effectiveLang)
  if (!scopedConfig) {
    scopedConfig = resolveLocaleConfig(locals.config, effectiveLang, i18nCfg)
    hexo._dragonflyI18nConfigCache.set(effectiveLang, scopedConfig)
  }
  locals.config = scopedConfig

  // 3. 按语言隔离 site.posts / site.categories / site.tags（保留 site._all 供需全量数据的场景）
  const index = hexo.locals?.get ? hexo.locals.get('dragonfly_i18n') : null
  const data = index?.localeData?.get(effectiveLang)
  if (data && locals.site) {
    locals.site = Object.assign(Object.create(locals.site), {
      posts: data.posts,
      categories: data.categories,
      tags: data.tags,
      _all: locals.site
    })
  }

  return locals
}

function wrapFragmentCache (hexo) {
  if (!hexo?.extend?.helper || hexo._dragonflyOrigFragmentCache) return
  const orig = hexo.extend.helper.get('fragment_cache')
  if (typeof orig !== 'function') return
  hexo._dragonflyOrigFragmentCache = orig
  hexo.extend.helper.register('fragment_cache', function (id, fn) {
    if (isI18nEnabled(hexo.theme?.config)) {
      const lang = this?.page?.lang || hexo.theme.config.i18n.default_lang || 'default'
      return orig.call(this, `i18n:${lang}:${id}`, fn)
    }
    return orig.call(this, id, fn)
  })
}

if (typeof hexo !== 'undefined' && hexo?.extend?.filter) {
  // priority 3：在 init.js (1) 之后、hidden.js (5) 之前为文档标注语言并应用 UI 文案覆写
  hexo.extend.filter.register('before_generate', () => prepareI18nDocuments(hexo), 3)

  // priority 8：在 hidden.js (5) 之后构建分语言索引，自动继承隐藏文章过滤结果
  hexo.extend.filter.register('before_generate', () => {
    wrapFragmentCache(hexo)
    buildI18nLocalsIndex(hexo)
  }, 8)

  // priority 5 / 20：Hexo post_permalink 先传 Post 对象给 10 级默认滤波器，再把生成的字符串传给后续滤波器
  let activePermalinkPost = null
  hexo.extend.filter.register('post_permalink', function (data) {
    if (data && typeof data === 'object') {
      activePermalinkPost = data
    }
    return data
  }, 5)

  hexo.extend.filter.register('post_permalink', function (permalink) {
    const post = activePermalinkPost
    activePermalinkPost = null
    if (typeof permalink !== 'string' || !post) return permalink
    const i18nCfg = getRuntimeI18nConfig(this)
    if (!i18nCfg) return permalink
    return applyPostPermalinkLocale(permalink, post, i18nCfg)
  }, 20)

  // priority 5：在 Hexo 内置 template_locals/i18n (10) 之前确保 page.lang 已归一化
  hexo.extend.filter.register('template_locals', function (locals) {
    return ensurePageLocale(locals, this)
  }, 5)

  // priority 15：在 Hexo 内置 template_locals/i18n (10) 之后绑定分语言 theme / config / site
  hexo.extend.filter.register('template_locals', function (locals) {
    return scopeTemplateLocals(locals, this)
  }, 15)
}

module.exports = {
  getRuntimeI18nConfig,
  prepareI18nDocuments,
  buildI18nLocalsIndex,
  ensurePageLocale,
  scopeTemplateLocals,
  wrapFragmentCache
}
