// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const pug = require('pug')

const defaults = require('../scripts/common/default_config')
const {
  normalizeI18nConfig,
  detectDocLocale,
  resolveTranslationKey,
  applyPostPermalinkLocale,
  normalizePageLocalePath,
  localeUrl,
  resolveLocaleTheme,
  resolveLocaleConfig,
  applyUiOverrides,
  getLocaleSearchPath,
  buildLocaleIndex,
  getPageTranslations,
  getSwitcherLocales,
  getHreflangLinks
} = require('../scripts/common/i18n')
const {
  prepareI18nDocuments,
  buildI18nLocalsIndex,
  ensurePageLocale,
  scopeTemplateLocals,
  wrapFragmentCache
} = require('../scripts/filters/i18n')
const {
  generateI18nIndex,
  generateI18nArchive,
  generateI18nCategory,
  generateI18nTag,
  generateI18nExtras,
  syncI18nGenerators
} = require('../scripts/generators/i18n')
const { generateMinisearch, generatePagefind } = require('../scripts/generators/search')
const { getRelatedPosts, resolvePostPagination } = require('../scripts/common/related')

const makeThemeConfig = (i18nOverrides = {}) => {
  const cfg = structuredClone(defaults)
  cfg.i18n = {
    enable: true,
    default_lang: 'zh-CN',
    prefix_default_locale: false,
    missing_translation: 'home',
    switcher: true,
    locales: {
      'zh-CN': {
        label: '简体中文',
        title: '中文博客',
        subtitle: '记录生活',
        aside: { card_announcement: { content: '中文公告' } }
      },
      en: {
        label: 'English',
        prefix: 'en',
        title: 'English Blog',
        subtitle: 'Notes',
        menu: { Home: '/ || fas fa-home', Archives: '/archives/ || fas fa-archive' },
        aside: { card_announcement: { content: 'English Notice' } },
        ui: { aside: { articles: 'Entries' }, 'page.archives': 'Timeline' }
      },
      ja: {
        label: '日本語',
        prefix: 'ja',
        fallback_posts: true
      }
    },
    ...i18nOverrides
  }
  return cfg
}

test('语言检测按 Front-matter > 目录前缀 > 文件名后缀 > 默认语言优先级生效', () => {
  const i18nCfg = normalizeI18nConfig(makeThemeConfig(), { language: 'zh-CN' })

  assert.equal(detectDocLocale({ source: '_posts/en/hello.md', lang: 'ja' }, i18nCfg).lang, 'ja')
  assert.equal(detectDocLocale({ source: '_posts/en/hello.md' }, i18nCfg).lang, 'en')
  assert.equal(detectDocLocale({ source: '_posts/en/sub/hello.md' }, i18nCfg).source, 'dir')
  assert.equal(detectDocLocale({ source: '_posts/hello.ja.md' }, i18nCfg).lang, 'ja')
  assert.equal(detectDocLocale({ source: '_posts/hello.ja.md' }, i18nCfg).source, 'suffix')
  assert.equal(detectDocLocale({ source: 'en/about/index.md' }, i18nCfg).lang, 'en')
  assert.equal(detectDocLocale({ source: 'about/index.en.md' }, i18nCfg).lang, 'en')
  assert.equal(detectDocLocale({ source: '_posts/plain.md' }, i18nCfg).lang, 'zh-CN')
})

test('同篇不同语言文档按相对路径自动配对，支持显式 translation_key 覆写', () => {
  const i18nCfg = normalizeI18nConfig(makeThemeConfig(), { language: 'zh-CN' })

  const k1 = resolveTranslationKey({ source: '_posts/tech/intro.md' }, i18nCfg)
  const k2 = resolveTranslationKey({ source: '_posts/en/tech/intro.md' }, i18nCfg)
  const k3 = resolveTranslationKey({ source: '_posts/tech/intro.ja.md' }, i18nCfg)
  assert.equal(k1, 'post:tech/intro')
  assert.equal(k2, k1)
  assert.equal(k3, k1)

  const p1 = resolveTranslationKey({ source: 'about/index.md' }, i18nCfg)
  const p2 = resolveTranslationKey({ source: 'en/about/index.md' }, i18nCfg)
  const p3 = resolveTranslationKey({ source: 'about/index.ja.md' }, i18nCfg)
  const p4 = resolveTranslationKey({ source: 'about.en.md' }, i18nCfg)
  assert.equal(p1, 'page:about')
  assert.equal(p2, p1)
  assert.equal(p3, p1)
  assert.equal(p4, p1)

  assert.equal(resolveTranslationKey({ source: '_posts/a.md', translation_key: 'custom-pair' }, i18nCfg), 'custom-pair')
})

test('applyPostPermalinkLocale、normalizePageLocalePath 与 localeUrl 正确处理前缀、abbrlink、子路径与外链', () => {
  const cfgNoDefaultPrefix = normalizeI18nConfig(makeThemeConfig({ prefix_default_locale: false }), {})
  const cfgWithDefaultPrefix = normalizeI18nConfig(makeThemeConfig({ prefix_default_locale: true }), {})

  // 默认规则清理目录/后缀冗余，并允许不同语言复用相同 abbrlink
  assert.equal(applyPostPermalinkLocale('2026/01/01/hello/', { source: '_posts/hello.md' }, cfgNoDefaultPrefix), '2026/01/01/hello/')
  assert.equal(applyPostPermalinkLocale('2026/01/01/en/hello/', { source: '_posts/en/hello.md' }, cfgNoDefaultPrefix), 'en/2026/01/01/hello/')
  assert.equal(applyPostPermalinkLocale('2026/01/01/hello.ja/', { source: '_posts/hello.ja.md' }, cfgNoDefaultPrefix), 'ja/2026/01/01/hello/')
  assert.equal(applyPostPermalinkLocale('article/a36a68fc/', { source: '_posts/hello.md' }, cfgNoDefaultPrefix), 'article/a36a68fc/')
  assert.equal(applyPostPermalinkLocale('article/a36a68fc/', { source: '_posts/en/hello.md' }, cfgNoDefaultPrefix), 'en/article/a36a68fc/')
  assert.equal(applyPostPermalinkLocale('article/a36a68fc/', { source: '_posts/hello.md' }, cfgWithDefaultPrefix), 'zh-cn/article/a36a68fc/')

  // 页面路径规范化
  assert.equal(normalizePageLocalePath({ source: 'about/index.en.md', path: 'about/index.en.html' }, cfgNoDefaultPrefix), 'en/about/index.html')
  assert.equal(normalizePageLocalePath({ source: 'en/about/index.md', path: 'en/about/index.html' }, cfgNoDefaultPrefix), 'en/about/index.html')
  assert.equal(normalizePageLocalePath({ source: 'about/index.md', path: 'about/index.html' }, cfgWithDefaultPrefix), 'zh-cn/about/index.html')

  // localeUrl：支持 root、子路径、幂等、跳过外链/锚点
  assert.equal(localeUrl('/archives/', 'zh-CN', cfgNoDefaultPrefix, '/'), '/archives/')
  assert.equal(localeUrl('/archives/', 'en', cfgNoDefaultPrefix, '/'), '/en/archives/')
  assert.equal(localeUrl('/en/archives/', 'en', cfgNoDefaultPrefix, '/'), '/en/archives/')
  assert.equal(localeUrl('/archives/', 'en', cfgNoDefaultPrefix, '/blog/'), '/blog/en/archives/')
  assert.equal(localeUrl('/blog/archives/', 'en', cfgNoDefaultPrefix, '/blog/'), '/blog/en/archives/')
  assert.equal(localeUrl('/', 'zh-CN', cfgWithDefaultPrefix, '/blog/'), '/blog/zh-cn/')
  assert.equal(localeUrl('https://example.test/doc', 'en', cfgNoDefaultPrefix, '/'), 'https://example.test/doc')
  assert.equal(localeUrl('mailto:hi@example.test', 'en', cfgNoDefaultPrefix, '/'), 'mailto:hi@example.test')
  assert.equal(localeUrl('#section', 'en', cfgNoDefaultPrefix, '/'), '#section')
})

test('VitePress 风格部分覆写与 ui 语言包覆写可无损继承并安全还原', () => {
  const baseTheme = makeThemeConfig()
  baseTheme.menu = { 首页: '/ || fas fa-home', 友链: '/link/ || fas fa-link' }
  const i18nCfg = normalizeI18nConfig(baseTheme, { language: 'zh-CN' })

  const enTheme = resolveLocaleTheme(baseTheme, 'en', i18nCfg)
  assert.deepEqual(Object.keys(enTheme.menu), ['Home', 'Archives'])
  assert.equal(enTheme.aside.card_announcement.content, 'English Notice')
  assert.equal(enTheme.aside.card_author.enable, true)
  // 基础配置未被原地修改
  assert.deepEqual(Object.keys(baseTheme.menu), ['首页', '友链'])
  assert.equal(baseTheme.aside.card_announcement.content, 'This is my Blog')

  const baseConfig = { title: 'Default', subtitle: 'Sub', author: 'Lynx', root: '/' }
  const enConfig = resolveLocaleConfig(baseConfig, 'en', i18nCfg)
  assert.equal(enConfig.title, 'English Blog')
  assert.equal(enConfig.subtitle, 'Notes')
  assert.equal(enConfig.author, 'Lynx')
  assert.equal(baseConfig.title, 'Default')

  // ui 局部覆写与主语言子标签回退（en-US -> en）+ 禁用还原
  const mockHexo = {
    theme: {
      i18n: {
        data: {
          default: { 'aside.articles': 'Articles', 'page.archives': 'Archives', 'nav.language': 'Language' },
          en: { 'aside.articles': 'Articles', 'page.archives': 'Archives', 'nav.language': 'Language' },
          'zh-CN': { 'aside.articles': '文章', 'page.archives': '归档', 'nav.language': '语言' }
        }
      }
    }
  }
  const withUsCfg = normalizeI18nConfig(makeThemeConfig({
    locales: {
      'zh-CN': { label: '简体中文' },
      'en-US': { label: 'English (US)', prefix: 'en', ui: { aside: { articles: 'Posts' } } }
    }
  }), {})

  applyUiOverrides(mockHexo, withUsCfg)
  assert.equal(mockHexo.theme.i18n.data['en-US']['aside.articles'], 'Posts')
  assert.equal(mockHexo.theme.i18n.data['en-US']['page.archives'], 'Archives')

  applyUiOverrides(mockHexo, { enable: false })
  assert.equal(mockHexo.theme.i18n.data['en-US'], undefined)
  assert.equal(mockHexo.theme.i18n.data.en['aside.articles'], 'Articles')
})

test('分语言生成器、分类标签隔离、缺译策略、搜索索引与推荐/上下篇隔离', async () => {
  const themeCfg = makeThemeConfig({ missing_translation: 'fallback_notice' })
  const hexoConfig = {
    url: 'https://example.test/blog',
    root: '/blog/',
    language: 'zh-CN',
    archive_dir: 'archives',
    category_dir: 'categories',
    tag_dir: 'tags',
    per_page: 10,
    index_generator: { per_page: 10, order_by: '-date' },
    archive_generator: { per_page: 10, yearly: true, monthly: true },
    category_generator: { per_page: 10 },
    tag_generator: { per_page: 10 }
  }
  const i18nCfg = normalizeI18nConfig(themeCfg, hexoConfig)

  const makeDate = iso => {
    const d = new Date(iso)
    return {
      valueOf: () => d.getTime(),
      year: () => d.getUTCFullYear(),
      month: () => d.getUTCMonth(),
      date: () => d.getUTCDate()
    }
  }

  const zhPost1 = {
    title: '你好世界',
    source: '_posts/hello.md',
    path: 'article/shared01/',
    lang: 'zh-CN',
    translation_key: 'post:hello',
    date: makeDate('2026-01-10T00:00:00Z'),
    content: '<p>中文正文 编译器优化</p>',
    categories: [{ name: 'Tech' }],
    tags: [{ name: 'Hexo' }],
    __post: true
  }
  const zhPost2 = {
    title: '仅中文文章',
    source: '_posts/only-zh.md',
    path: 'article/onlyzh01/',
    lang: 'zh-CN',
    translation_key: 'post:only-zh',
    date: makeDate('2026-01-05T00:00:00Z'),
    content: '<p>中文独有 编译器优化</p>',
    categories: [{ name: 'Tech' }],
    tags: [{ name: 'Hexo' }],
    __post: true
  }
  const enPost1 = {
    title: 'Hello World',
    source: '_posts/en/hello.md',
    path: 'en/article/shared01/',
    lang: 'en',
    translation_key: 'post:hello',
    date: makeDate('2026-01-10T00:00:00Z'),
    content: '<p>English body compiler optimization</p>',
    categories: [{ name: 'Tech' }],
    tags: [{ name: 'Hexo' }],
    __post: true
  }

  const allPosts = [zhPost1, zhPost2, enPost1]
  const categories = [{ _id: 'c1', name: 'Tech', path: 'categories/Tech/', posts: allPosts, length: 3 }]
  const tags = [{ _id: 't1', name: 'Hexo', path: 'tags/Hexo/', posts: allPosts, length: 3 }]
  const pages = [
    { title: '关于', source: 'about/index.md', path: 'about/index.html', lang: 'zh-CN', translation_key: 'page:about' },
    { title: 'About', source: 'en/about/index.md', path: 'en/about/index.html', lang: 'en', translation_key: 'page:about' },
    { title: '标签', source: 'tags/index.md', path: 'tags/index.html', type: 'tags', lang: 'zh-CN' }
  ]

  const index = buildLocaleIndex({ posts: allPosts, pages, categories, tags, i18nCfg, config: hexoConfig })
  assert.equal(index.localeData.get('zh-CN').posts.length, 2)
  assert.equal(index.localeData.get('en').posts.length, 1)
  assert.equal(index.localeData.get('ja').posts.length, 0)
  // ja 开启了 fallback_posts: true，首页包含 2 篇默认语言回退文章
  assert.equal(index.localeData.get('ja').homePosts.length, 2)
  assert.equal(index.localeData.get('ja').homePosts[0]._i18n_fallback, true)

  // 分类/标签按语言隔离计数与路径
  assert.equal(index.localeData.get('zh-CN').categories[0].length, 2)
  assert.equal(index.localeData.get('zh-CN').categories[0].path, 'categories/Tech/')
  assert.equal(index.localeData.get('en').categories[0].length, 1)
  assert.equal(index.localeData.get('en').categories[0].path, 'en/categories/Tech/')

  const genCtx = {
    config: hexoConfig,
    theme: { config: themeCfg, i18n: { _p: () => key => key } }
  }
  const locals = { dragonfly_i18n: index, posts: allPosts, pages, categories, tags }

  const indexRoutes = generateI18nIndex.call(genCtx, locals)
  assert.deepEqual(indexRoutes.map(r => r.path), ['', 'en/', 'ja/'])

  const archiveRoutes = generateI18nArchive.call(genCtx, locals)
  assert.ok(archiveRoutes.some(r => r.path === 'archives/' && r.data.lang === 'zh-CN'))
  assert.ok(archiveRoutes.some(r => r.path === 'en/archives/' && r.data.lang === 'en'))
  assert.ok(!archiveRoutes.some(r => r.path.startsWith('ja/archives/')))

  const catRoutes = generateI18nCategory.call(genCtx, locals)
  assert.deepEqual(catRoutes.map(r => r.path), ['categories/Tech/', 'en/categories/Tech/'])

  const tagRoutes = generateI18nTag.call(genCtx, locals)
  assert.deepEqual(tagRoutes.map(r => r.path), ['tags/Hexo/', 'en/tags/Hexo/'])

  const extraRoutes = generateI18nExtras.call(genCtx, locals)
  // 自动为 en 与 ja 克隆 tags 总览页
  assert.ok(extraRoutes.some(r => r.path === 'en/tags/index.html'))
  assert.ok(extraRoutes.some(r => r.path === 'ja/tags/index.html'))
  // fallback_notice 为未翻译文章生成带标记的回退路由
  const enFallback = extraRoutes.find(r => r.path === 'en/article/onlyzh01/')
  assert.ok(enFallback)
  assert.equal(enFallback.data._i18n_fallback, true)
  assert.equal(enFallback.data._i18n_canonical_path, 'article/onlyzh01/')

  // 已翻译文章的 hreflang 与 switcher 指向对等译文且不重复子路径 /blog/blog/
  const hreflangs = getHreflangLinks(zhPost1, index, hexoConfig)
  assert.deepEqual(hreflangs, [
    { hreflang: 'zh-CN', href: 'https://example.test/blog/article/shared01/' },
    { hreflang: 'en', href: 'https://example.test/blog/en/article/shared01/' },
    { hreflang: 'x-default', href: 'https://example.test/blog/article/shared01/' }
  ])

  // 未翻译文章不输出失效 hreflang，且在 hide 模式下隐藏无译文项
  assert.deepEqual(getHreflangLinks(zhPost2, index, hexoConfig), [])
  const hideIndex = { ...index, config: { ...i18nCfg, missingTranslation: 'hide' } }
  assert.deepEqual(getSwitcherLocales(zhPost2, hideIndex, hexoConfig).map(x => x.lang), ['zh-CN'])
  const homeIndex = { ...index, config: { ...i18nCfg, missingTranslation: 'home' } }
  const homeSwitch = getSwitcherLocales(zhPost2, homeIndex, hexoConfig)
  assert.equal(homeSwitch.find(x => x.lang === 'en').url, '/blog/en/')

  // 相关文章与上下篇导航不跨语言
  const related = getRelatedPosts(zhPost1, allPosts, themeCfg)
  assert.deepEqual(related.map(r => r.path), ['article/onlyzh01/'])
  assert.deepEqual(getRelatedPosts(enPost1, allPosts, themeCfg), [])

  const navZh = resolvePostPagination(zhPost1, allPosts, themeCfg)
  assert.equal(navZh.prev?.path, 'article/onlyzh01/')
  assert.equal(navZh.next, null)
  const navEn = resolvePostPagination(enPost1, allPosts, themeCfg)
  assert.equal(navEn.prev, null)
  assert.equal(navEn.next, null)

  // MiniSearch 分语言输出 search.json / search.en.json / search.ja.json
  const searchOutputs = generateMinisearch(locals, { config: hexoConfig, theme: { config: themeCfg } })
  assert.deepEqual(searchOutputs.map(s => s.path), ['search.json', 'search.en.json', 'search.ja.json'])
  assert.equal(JSON.parse(searchOutputs[0].data).length, 2)
  assert.equal(JSON.parse(searchOutputs[1].data).length, 1)
  assert.equal(JSON.parse(searchOutputs[1].data)[0].title, 'Hello World')
  assert.equal(getLocaleSearchPath('search.json', 'en', i18nCfg), 'search.en.json')

  // Pagefind 按文档语言分片输出多语言 entry
  const pfFiles = await generatePagefind(locals, { config: hexoConfig, theme: { config: themeCfg } })
  const entry = JSON.parse(pfFiles.find(f => f.path === 'pagefind/pagefind-entry.json').data.toString('utf8'))
  assert.ok(entry.languages['zh-cn'])
  assert.ok(entry.languages.en)
})

test('fragment_cache 按语言隔离且关闭 i18n 时完全直通，生成器热重载可安全还原', () => {
  const seenKeys = []
  let registeredCache = (id, fn) => { seenKeys.push(id); return fn() }
  const registeredGens = { index: () => 'orig-index', archive: () => 'orig-archive' }
  const mockHexo = {
    config: { language: 'zh-CN', root: '/' },
    theme: { config: makeThemeConfig({ enable: true }), i18n: { data: {} } },
    locals: {
      _map: new Map(),
      get (k) { const v = this._map.get(k); return typeof v === 'function' ? v() : v },
      set (k, v) { this._map.set(k, v) }
    },
    extend: {
      helper: {
        get: name => (name === 'fragment_cache' ? registeredCache : null),
        register: (name, fn) => { if (name === 'fragment_cache') registeredCache = fn }
      },
      generator: {
        get: name => registeredGens[name],
        register: (name, fn) => { registeredGens[name] = fn }
      }
    }
  }

  wrapFragmentCache(mockHexo)
  registeredCache.call({ page: { lang: 'zh-CN' } }, 'sidebar', () => 'zh')
  registeredCache.call({ page: { lang: 'en' } }, 'sidebar', () => 'en')
  assert.deepEqual(seenKeys, ['i18n:zh-CN:sidebar', 'i18n:en:sidebar'])

  syncI18nGenerators(mockHexo)
  assert.equal(registeredGens.index, generateI18nIndex)

  // 关闭 i18n：fragment_cache 直通、生成器还原为原始实现
  mockHexo.theme.config.i18n.enable = false
  seenKeys.length = 0
  registeredCache.call({ page: { lang: 'zh-CN' } }, 'sidebar', () => 'plain')
  assert.deepEqual(seenKeys, ['sidebar'])

  syncI18nGenerators(mockHexo)
  assert.equal(registeredGens.index(), 'orig-index')
  assert.equal(registeredGens.archive(), 'orig-archive')

  // filter 辅助函数确保未标注页面归一化语言并在关闭时重置
  mockHexo.theme.config.i18n.enable = true
  mockHexo.locals.set('posts', () => [])
  mockHexo.locals.set('pages', () => [])
  mockHexo.locals.set('categories', () => [])
  mockHexo.locals.set('tags', () => [])
  prepareI18nDocuments(mockHexo)
  buildI18nLocalsIndex(mockHexo)
  const pageLocals = { path: 'en/custom/', page: {}, theme: mockHexo.theme.config, config: mockHexo.config, site: { posts: [], categories: [], tags: [] } }
  ensurePageLocale(pageLocals, mockHexo)
  assert.equal(pageLocals.page.lang, 'en')
  scopeTemplateLocals(pageLocals, mockHexo)
  assert.equal(pageLocals.config.title, 'English Blog')
  assert.equal(pageLocals.theme.aside.card_announcement.content, 'English Notice')
})

test('模板渲染语言切换器（带 data-no-swup）、hreflang 与回退提示横幅', () => {
  const theme = makeThemeConfig()
  theme.asset = { main_css: '/css/index.css', fontawesome: '/fa.css', egjs_infinitegrid: '/ig.js' }

  const switcherItems = [
    { lang: 'zh-CN', label: '简体中文', hreflang: 'zh-CN', url: '/article/a/', active: true, available: true },
    { lang: 'en', label: 'English', hreflang: 'en', url: '/en/article/a/', active: false, available: true }
  ]

  const navHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/header/nav.pug'), {
    theme,
    config: { title: '中文博客', root: '/' },
    page: { title: '测试', lang: 'zh-CN' },
    globalPageType: 'post',
    url_for: v => v,
    locale_url: v => v,
    _p: k => k,
    trim: s => String(s).trim(),
    partial: () => '',
    switcher_locales: () => switcherItems,
    current_locale_label: () => '简体中文'
  })
  assert.ok(navHtml.includes('class="menus_items i18n-switcher"'))
  assert.ok(navHtml.includes('href="/en/article/a/"'))
  assert.ok(navHtml.includes('data-no-swup'))
  assert.ok(navHtml.includes('hreflang="en"'))

  const headHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/head.pug'), {
    theme,
    config: { title: 'English Blog', subtitle: '', author: 'Lynx', root: '/', pretty_urls: { trailing_index: false, trailing_html: false } },
    page: { title: 'Fallback', _i18n_fallback: true, _i18n_canonical_path: 'article/onlyzh01/' },
    globalPageType: 'post',
    _p: k => k,
    url_for: v => v,
    full_url_for: v => 'https://example.test/' + String(v).replace(/^\/+/, ''),
    urlNoIndex: () => 'https://example.test/en/article/onlyzh01/',
    favicon_tag: () => '',
    partial: () => '',
    fragment_cache: (_, fn) => fn(),
    inject_head_js: () => '',
    injectHtml: () => '',
    resolveTopImg: () => false,
    isBgImageUrl: () => false,
    needs_katex_css: () => false,
    open_graph: () => '',
    is_home: () => false,
    toc: () => '',
    safeJSON: JSON.stringify,
    hreflang_links: () => [
      { hreflang: 'zh-CN', href: 'https://example.test/article/a/' },
      { hreflang: 'en', href: 'https://example.test/en/article/a/' },
      { hreflang: 'x-default', href: 'https://example.test/article/a/' }
    ]
  })
  assert.ok(headHtml.includes('rel="canonical" href="https://example.test/article/onlyzh01/"'))
  assert.ok(headHtml.includes('rel="alternate" hreflang="zh-CN" href="https://example.test/article/a/"'))
  assert.ok(headHtml.includes('rel="alternate" hreflang="x-default" href="https://example.test/article/a/"'))
})
