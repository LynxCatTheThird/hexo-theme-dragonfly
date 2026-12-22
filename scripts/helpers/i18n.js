// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const {
  isI18nEnabled,
  getLocaleEntry,
  localeUrl,
  getPageTranslations,
  getSwitcherLocales,
  getHreflangLinks,
  getLocaleSearchPath
} = require('../common/i18n')
const { resolvePrimaryLanguage } = require('../common/search-content')

const getI18nIndex = hexo => {
  try {
    return hexo?.locals?.get ? hexo.locals.get('dragonfly_i18n') : null
  } catch {
    return null
  }
}

hexo.extend.helper.register('i18n_enabled', function () {
  return isI18nEnabled(this.theme || hexo.theme?.config)
})

hexo.extend.helper.register('current_lang', function (page) {
  const targetPage = page || this.page
  if (isI18nEnabled(this.theme || hexo.theme?.config)) {
    const index = getI18nIndex(hexo)
    const entry = getLocaleEntry(targetPage?.lang || targetPage?.language, index?.config)
    if (entry) return entry.code
  }
  return resolvePrimaryLanguage(targetPage?.lang || targetPage?.language || this.config?.language, 'en')
})

hexo.extend.helper.register('current_locale_label', function (page) {
  const index = getI18nIndex(hexo)
  if (!index?.config?.enable) return ''
  const targetPage = page || this.page
  const entry = getLocaleEntry(targetPage?.lang || targetPage?.language, index.config)
  return entry ? entry.label : ''
})

hexo.extend.helper.register('locale_url', function (rawPath, targetLang) {
  if (!isI18nEnabled(this.theme || hexo.theme?.config)) {
    return this.url_for(rawPath)
  }
  const index = getI18nIndex(hexo)
  if (!index?.config?.enable) {
    return this.url_for(rawPath)
  }
  const lang = targetLang || this.page?.lang || index.config.defaultLang
  const root = this.config?.root || hexo.config?.root || '/'
  return localeUrl(rawPath, lang, index.config, root)
})

hexo.extend.helper.register('page_translations', function (page) {
  const index = getI18nIndex(hexo)
  if (!index?.config?.enable) return []
  return getPageTranslations(page || this.page, index, this.config || hexo.config)
})

hexo.extend.helper.register('switcher_locales', function (page) {
  const index = getI18nIndex(hexo)
  if (!index?.config?.enable) return []
  return getSwitcherLocales(page || this.page, index, this.config || hexo.config)
})

hexo.extend.helper.register('hreflang_links', function (page) {
  const index = getI18nIndex(hexo)
  if (!index?.config?.enable) return []
  return getHreflangLinks(page || this.page, index, this.config || hexo.config)
})

hexo.extend.helper.register('locale_search_path', function (basePath, targetLang) {
  const index = getI18nIndex(hexo)
  if (!index?.config?.enable) {
    return String(basePath || 'search.json').replace(/^\/+/, '') || 'search.json'
  }
  const lang = targetLang || this.page?.lang || index.config.defaultLang
  return getLocaleSearchPath(basePath, lang, index.config)
})
