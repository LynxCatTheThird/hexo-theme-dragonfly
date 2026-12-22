// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { escapeHTML } = require('hexo-util')
const { extractCleanText, collectSearchDocs, resolvePrimaryLanguage, loadPagefind } = require('../common/search-content')
const { isI18nEnabled, normalizeI18nConfig, detectDocLocale, matchLocaleCode, getLocaleSearchPath } = require('../common/i18n')

const PAGEFIND_EXCLUDE_SELECTORS = [
  'script',
  'style',
  'textarea',
  'noscript',
  'template',
  'svg',
  'math',
  'mjx-container',
  'mjx-assistive-mml',
  '[aria-hidden="true"]',
  '[hidden]:not(.tab-item-content)',
  '.gutter',
  '.line-numbers-rows',
  '.katex',
  '.katex-html',
  '.katex-mathml',
  '.mermaid',
  '.language-mermaid',
  '.mermaid-wrap',
  '.mermaid-src',
  '.copy-button',
  '.code-expand-btn',
  '.echarts-container',
  '.chartjs-container',
  '.chartjs-src',
  '.gallery-items',
  '.header-anchor',
  '.headerlink',
  '.hide-button',
  '.post-notice'
]

const buildPagefindHtml = (doc, lang) => {
  const safeTitle = escapeHTML(doc.title)
  const metaFilters = [
    ...doc.tags.map(tag => `<meta data-pagefind-filter="tag[content]" content="${escapeHTML(tag)}">`),
    ...doc.categories.map(cat => `<meta data-pagefind-filter="category[content]" content="${escapeHTML(cat)}">`)
  ].join('')
  const taxonomyText = [...doc.categories, ...doc.tags].filter(Boolean).join(' ')
  const taxonomyNode = taxonomyText
    ? `<span data-pagefind-weight="5" data-pagefind-index-attrs="data-taxonomy" data-taxonomy="${escapeHTML(taxonomyText)}"></span>`
    : ''
  const body = doc.encrypted
    ? `<span data-pagefind-meta="encrypted:true"></span>${taxonomyNode}`
    : `${doc.html}${taxonomyNode}`
  return `<!DOCTYPE html><html lang="${escapeHTML(lang)}"><head><meta charset="utf-8"><title>${safeTitle}</title>${metaFilters}</head><body><main data-pagefind-body><h1 data-pagefind-meta="title">${safeTitle}</h1>${body}</main></body></html>`
}

const buildJsonRecords = docs => docs.map(doc => {
  const { content, headings, sections } = doc.encrypted ? { content: '', headings: '', sections: [] } : extractCleanText(doc.html)
  const record = {
    title: doc.title,
    url: doc.url,
    headings,
    content,
    tags: doc.tags,
    categories: doc.categories
  }
  if (sections.length) record.sections = sections
  if (doc.encrypted) record.encrypted = true
  return record
})

const generateJsonSearch = (locals, hexo, cfg = {}) => {
  const outPath = String(cfg.path || 'search.json').replace(/^\/+/, '') || 'search.json'
  const docs = collectSearchDocs(locals, cfg.field, hexo)
  if (!isI18nEnabled(hexo?.theme?.config)) {
    return [{
      path: outPath,
      data: JSON.stringify(buildJsonRecords(docs))
    }]
  }

  const i18nIndex = locals?.dragonfly_i18n
  const i18nCfg = i18nIndex?.config || normalizeI18nConfig(hexo.theme.config, hexo.config)
  const buckets = new Map()
  for (const locale of i18nCfg.locales) {
    buckets.set(locale.code, [])
  }
  for (const doc of docs) {
    const detected = detectDocLocale(doc, i18nCfg).lang
    const matched = matchLocaleCode(detected, i18nCfg) || i18nCfg.defaultLang
    const target = buckets.has(matched) ? matched : i18nCfg.defaultLang
    buckets.get(target).push(doc)
  }

  const outputs = []
  for (const locale of i18nCfg.locales) {
    outputs.push({
      path: getLocaleSearchPath(outPath, locale.code, i18nCfg),
      data: JSON.stringify(buildJsonRecords(buckets.get(locale.code) || []))
    })
  }
  return outputs
}

const generateMinisearch = (locals, hexo) => generateJsonSearch(locals, hexo, hexo.theme?.config?.search?.minisearch || {})

const generateFuse = (locals, hexo) => generateJsonSearch(locals, hexo, hexo.theme?.config?.search?.fuse || {})

const generatePagefind = async (locals, hexo) => {
  const cfg = hexo.theme?.config?.search?.pagefind || {}
  const bundlePath = String(cfg.bundle_path || 'pagefind').replace(/^\/+|\/+$/g, '') || 'pagefind'
  const fallbackLang = resolvePrimaryLanguage(hexo.config?.language, 'en')
  const i18nActive = isI18nEnabled(hexo?.theme?.config)
  const i18nCfg = i18nActive ? (locals?.dragonfly_i18n?.config || normalizeI18nConfig(hexo.theme.config, hexo.config)) : null
  const docs = collectSearchDocs(locals, cfg.field, hexo)
  const pagefind = await loadPagefind()

  let index = null
  try {
    const created = await pagefind.createIndex({
      excludeSelectors: PAGEFIND_EXCLUDE_SELECTORS
    })
    if (created.errors?.length) {
      throw new Error(`Pagefind createIndex failed: ${created.errors.join('; ')}`)
    }
    index = created.index

    for (const doc of docs) {
      const detectedLang = i18nCfg ? detectDocLocale(doc, i18nCfg).lang : null
      const docLang = i18nActive && (detectedLang || doc.lang)
        ? resolvePrimaryLanguage(detectedLang || doc.lang, fallbackLang)
        : fallbackLang
      const added = await index.addHTMLFile({
        url: doc.url,
        content: buildPagefindHtml(doc, docLang)
      })
      if (added.errors?.length) {
        throw new Error(`Pagefind addHTMLFile failed for ${doc.url}: ${added.errors.join('; ')}`)
      }
    }

    const { files, errors } = await index.getFiles()
    if (errors?.length) {
      throw new Error(`Pagefind getFiles failed: ${errors.join('; ')}`)
    }

    return files.map(file => ({
      path: `${bundlePath}/${file.path.replace(/^\/+/, '')}`,
      data: Buffer.from(file.content)
    }))
  } finally {
    if (index) {
      await index.deleteIndex().catch(() => {})
    }
    await pagefind.close().catch(() => {})
  }
}

if (typeof hexo !== 'undefined') {
  hexo.extend.generator.register('dragonfly_search_minisearch', function (locals) {
    if (this.theme?.config?.search?.use !== 'minisearch') return []
    return generateMinisearch(locals, this)
  })

  hexo.extend.generator.register('dragonfly_search_fuse', function (locals) {
    if (this.theme?.config?.search?.use !== 'fuse') return []
    return generateFuse(locals, this)
  })

  hexo.extend.generator.register('dragonfly_search_pagefind', async function (locals) {
    if (this.theme?.config?.search?.use !== 'pagefind') return []
    return generatePagefind(locals, this)
  })
}

module.exports = {
  PAGEFIND_EXCLUDE_SELECTORS,
  buildPagefindHtml,
  generateJsonSearch,
  generateMinisearch,
  generateFuse,
  generatePagefind
}
