// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

function load (relative, hexo) {
  const file = path.resolve(__dirname, '..', relative)
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { hexo, require: createRequire(file) })
}

test('ECharts preserves stable IDs, escaped data and invalid fences', () => {
  let render
  const warnings = []
  load('scripts/filters/echarts.js', {
    theme: { config: { charts: { echarts: { enable: true, option: { animation: false } } } } },
    log: { warn: message => warnings.push(message) },
    extend: { filter: { register: (_, callback) => { render = callback } } }
  })
  const fence = '```echarts\n{"title":{"text":"</textarea><script>bad</script>"}}\n```'
  const input = { source: 'post.md', content: `${fence}\n\n${fence}` }
  const first = render({ ...input }).content
  assert.equal(first, render({ ...input }).content)
  assert.notEqual(first, render({ ...input, source: 'other.md' }).content)
  assert.equal(new Set([...first.matchAll(/id="(echarts-[^"]+)" class/g)].map(m => m[1])).size, 2)
  assert.ok(first.includes('&lt;/textarea&gt;'))
  assert.ok(!first.includes('<script'))
  for (const value of ['null', '[]', 'invalid']) {
    const content = `\`\`\`echarts\n${value}\n\`\`\``
    assert.equal(render({ source: 'bad.md', content }).content, content)
  }
  assert.equal(warnings.length, 3)
  const literal = '````markdown\n' + fence + '\n````'
  assert.equal(render({ source: 'example.md', content: literal }).content, literal)
  const template = render({ source: 'template.md', content: '```echarts\n{"title":{"text":"{% sample %}"}}\n```' }).content
  assert.ok(!template.includes('{%'))
})

test('search content extraction excludes encrypted text, line numbers, math layers and hidden chart payloads without mutating posts', () => {
  const { collectSearchDocs, extractCleanText } = require('../scripts/common/search-content')
  const original = {
    title: 'Visible',
    path: 'visible/',
    content: '<h2 id="sec">Heading One<a class="header-anchor" href="#sec">#</a></h2><p>Hello &amp; world</p>' +
      '<div class="tabs"><div class="nav-tabs"><button>Tab1</button><button>Tab2</button></div><div class="tab-contents"><div class="tab-item-content active">First tab</div><div class="tab-item-content" hidden>Second tab</div></div></div>' +
      '<div class="gallery-container"><div class="gallery-items">[{"url":"https://img.test/a.jpg"}]</div></div>' +
      '<pre><code class="language-mermaid">graph TD; A--&gt;B</code></pre>' +
      '<span class="hide-inline"><button class="hide-button">查看答案</button><span class="hide-content">Hidden answer</span></span>' +
      '<div hidden>secret-hidden-div</div>' +
      '<figure class="highlight"><table><tr><td class="gutter"><pre><span class="line">1</span><span class="line">2</span></pre></td><td class="code"><pre><span class="line">const x = 1</span></pre></td></tr></table></figure>' +
      '<span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">\\frac{a}{b}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">ab</span></span>' +
      '<mjx-container><svg><text>ignored</text></svg></mjx-container>' +
      '<textarea>{"secret":42}</textarea><script>payload</script>'
  }
  const locked = { title: 'Locked', path: 'locked/', encrypt: true, content: 'never index private body', _content: 'private markdown' }
  const hidden = { title: 'Skipped', path: 'skipped/', indexing: false, content: 'hidden post' }
  const docs = collectSearchDocs({ posts: [original, locked, hidden], pages: [] }, 'post', { config: { root: '/blog/' }, theme: { config: { encrypt: { noindex: false } } } })
  assert.equal(docs.length, 2)
  assert.equal(docs[0].url, '/blog/visible/')
  const cleaned = extractCleanText(docs[0].html)
  assert.equal(cleaned.headings, 'Heading One')
  assert.ok(cleaned.content.includes('Tab1 Tab2'))
  assert.ok(cleaned.content.includes('Second tab'))
  assert.ok(cleaned.content.includes('Hidden answer'))
  assert.ok(!cleaned.content.includes('查看答案'))
  assert.ok(!cleaned.content.includes('img.test'))
  assert.ok(!cleaned.content.includes('graph TD'))
  assert.ok(!cleaned.content.includes('secret-hidden-div'))
  assert.ok(!cleaned.content.includes('secret'))
  assert.ok(!cleaned.content.includes('frac'))
  assert.ok(!cleaned.content.includes('ignored'))
  assert.equal(docs[1].encrypted, true)
  assert.equal(docs[1].html, '')
  assert.ok(original.content.includes('secret'))
  assert.equal(locked._content, 'private markdown')
})

test('structured data respects disable, emits valid JSON and does not mutate alternate names', () => {
  const pug = require('pug')
  const file = path.resolve(__dirname, '../layout/includes/head/structured_data.pug')
  const theme = { seo: { structured_data: { enable: true, alternate_name: ['One'] } }, avatar: { img: '' }, post: { copyright: {} } }
  const locals = {
    theme, config: { url: 'https://example.test/', title: 'Site', author: 'Author', subtitle: 'Sub' },
    page: { layout: 'post', title: '</script><img>', permalink: 'https://example.test/post/', date: new Date('2026-01-01') },
    full_url_for: value => value, url_for: value => value, is_home: () => false
  }
  const html = pug.renderFile(file, locals)
  const body = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]
  assert.equal(JSON.parse(body).headline, locals.page.title)
  assert.ok(!body.includes('</script>'))
  assert.equal(pug.renderFile(file, { ...locals, theme: { ...theme, seo: { structured_data: { enable: false } } } }), '')
  assert.equal(pug.renderFile(file, { ...locals, page: { layout: 'page' } }), '')
  const home = { ...locals, page: {}, is_home: () => true }
  assert.equal(pug.renderFile(file, home), pug.renderFile(file, home))
  assert.deepEqual(theme.seo.structured_data.alternate_name, ['One'])
})

test('Hexo scripts parse', () => {
  for (const dir of ['scripts']) {
    const base = path.resolve(__dirname, '..', dir)
    for (const file of fs.readdirSync(base, { recursive: true }).filter(f => f.endsWith('.js'))) {
      new vm.Script(fs.readFileSync(path.join(base, file), 'utf8'), { filename: file })
    }
  }
})

test('the three retained comment systems render their integrations', () => {
  const pug = require('pug')
  const defaults = require('../scripts/common/default_config')
  for (const name of ['Artalk', 'Twikoo', 'Waline']) {
    const theme = structuredClone(defaults)
    theme.comments.use = [name]
    theme.asset = {}
    theme.comments.waline.server_url = 'https://comments.invalid'
    theme.comments.artalk.server = 'https://comments.invalid'
    theme.comments.twikoo.env_id = 'https://comments.invalid'
    const locals = { theme, page: {}, _p: key => key, url_for: value => value || '', partial: () => '' }
    const root = path.resolve(__dirname, '../layout/includes/third-party')
    const html = pug.renderFile(path.join(root, 'comments/index.pug'), locals)
    assert.ok(html.includes(`id="${name.toLowerCase()}-wrap"`))
    for (const part of [`comments/${name.toLowerCase()}.pug`, 'card-post-count/index.pug', 'newest-comments/index.pug']) {
      assert.ok(pug.renderFile(path.join(root, part), locals).includes('<script'))
    }
  }
})

test('retained comment systems keep comment counts and their own page views', () => {
  const pug = require('pug')
  const defaults = require('../scripts/common/default_config')
  const file = path.resolve(__dirname, '../layout/includes/header/post-info.pug')
  for (const [name, view, count] of [['Artalk', 'ArtalkPV', 'ArtalkCount'], ['Twikoo', 'twikoo_visitors', 'twikoo-count'], ['Waline', 'waline-pageview-count', 'waline-comment-count']]) {
    const theme = structuredClone(defaults)
    theme.comments.use = [name]
    theme.comments.lazyload = false
    theme.comments.count = true
    theme.comments[name.toLowerCase()][name === 'Waline' ? 'pageview' : 'visitor'] = true
    theme.post_meta.post.date_type = false
    theme.post_meta.post.categories = false
    const html = pug.renderFile(file, { theme, page: { title: 'Test', path: 'post/', categories: { data: [] } }, _p: key => key, url_for: v => v })
    assert.ok(html.includes(view))
    assert.ok(html.includes(count))
  }
})

test('Waline preserves option overrides and destroys regular page instances once', () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.comments.use = ['Waline']
  theme.comments.lazyload = false
  theme.comments.waline.option = { pageview: true }
  theme.asset = {}
  const html = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/comments/waline.pug'), { theme, url_for: value => value || '' })
  const script = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]
  let config, destroyCount = 0, cleanup
  const target = { isConnected: true }
  const document = { querySelector: () => target }
  vm.runInNewContext(script, {
    window: { location: { pathname: '/post/' }, walineFn: options => { config = options; return { destroy: () => destroyCount++ } } },
    document,
    GLOBAL_CONFIG_SITE: { pageType: 'post' }, GLOBAL_CONFIG: { lightbox: 'null' },
    dragonfly: { addGlobalFn: (key, fn) => { if (key === 'pageCleanup') cleanup = fn }, addPageFn () {} },
    setTimeout: fn => fn()
  })
  assert.equal(config.pageview, true)
  assert.equal(config.el, target)
  cleanup()
  cleanup()
  assert.equal(destroyCount, 1)
})

test('Artalk binds theme counters and registers cleanup without a lightbox', async () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.comments.use = ['Artalk']
  theme.comments.lazyload = false
  theme.asset = {}
  const html = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/comments/artalk.pug'), { theme, url_for: value => value || '' })
  const script = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]
  let config, destroyed = 0
  const functions = {}, target = { isConnected: true }
  const Artalk = { init: options => { config = options; return { destroy: () => destroyed++, setDarkMode () {} } } }
  const document = { querySelector: () => target, documentElement: { getAttribute: () => 'light' } }
  vm.runInNewContext(script, { window: { Artalk, swup: {} }, Artalk, document, location: { pathname: '/post/' }, GLOBAL_CONFIG_SITE: { pageType: 'post' }, GLOBAL_CONFIG: { lightbox: 'null' }, dragonfly: { addGlobalFn: (key, fn) => { functions[key] = fn }, addPageFn: (key, fn) => { functions[key] = fn } }, setTimeout: fn => fn() })
  await Promise.resolve()
  assert.equal(config.pvEl, '#ArtalkPV')
  assert.equal(config.countEl, '#ArtalkCount')
  assert.equal(config.pageVote, false)
  assert.equal(typeof functions.themeChange, 'function')
  functions.pageCleanup()
  functions.pageCleanup()
  assert.equal(destroyed, 1)
})

test('visitor counter captures the page URL, keeps the UV flag and ignores departed elements', async () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.visitor_counter.element_id = { site_uv: 'uv', site_pv: 'pv', page_pv: 'page' }
  const html = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/visitor-counter.pug'), { theme })
  const script = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]
  const targets = { uv: { isConnected: true }, pv: { isConnected: true }, page: { isConnected: true } }
  const document = { cookie: '', getElementById: id => targets[id] }
  const location = { href: 'https://site.test/first/', host: 'site.test', protocol: 'https:' }
  const calls = []
  let resolveRequest
  const context = { document, location, AbortController, setTimeout: () => 0, clearTimeout () {}, console,
    fetch: (_, options) => { calls.push(JSON.parse(options.body)); return new Promise(resolve => { resolveRequest = resolve }) }
  }
  const pending = vm.runInNewContext(script, context)
  location.href = 'https://site.test/second/'
  targets.page.isConnected = false
  const response = { ok: true, json: async () => ({ status: 'success', data: { site_uv: 0, site_pv: 12, page_pv: 2 } }) }
  resolveRequest(response)
  await pending
  assert.equal(calls[0].url, 'https://site.test/first/')
  assert.equal(calls[0].isNewUv, true)
  assert.equal(targets.uv.textContent, 0)
  assert.equal(targets.page.textContent, undefined)
  const second = vm.runInNewContext(script, context)
  resolveRequest(response)
  await second
  assert.equal(calls[1].isNewUv, false)
})

test('comment labels follow comments.text while the switch remains named', () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.comments.use = ['Artalk', 'Waline']
  theme.comments.text = false
  const html = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/comments/index.pug'), { theme, _p: key => key })
  assert.ok(!html.includes('first-comment'))
  assert.ok(html.includes('aria-label="Artalk / Waline"'))
  assert.ok(html.includes('<button'))
})

test('TOC anchor updates preserve navigation history and query parameters', () => {
  const window = { addEventListener () {}, location: { href: 'https://site.test/post/?highlight=x', pathname: '/post/', search: '?highlight=x', hash: '' } }
  let result
  window.history = { state: { source: 'swup', index: 3, random: 0.5 }, replaceState: (state, title, url) => { result = { state, title, url } } }
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../browser/utils.js'), 'utf8'), { window, URL, location: window.location, GLOBAL_CONFIG_SITE: { title: 'Post' } })
  window.dragonfly.updateAnchor('#section')
  assert.equal(result.state.source, 'swup')
  assert.equal(result.state.index, 3)
  assert.equal(result.state.url, 'https://site.test/post/?highlight=x#section')
})

test('MathJax configuration forwards loader, font, TeX and document options', () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.asset = { mathjax: '/mathjax.js' }
  Object.assign(theme.math.mathjax, { loader: { load: ['[tex]/physics'] }, output: { font: 'mathjax-tex' }, tex: { macros: { R: '\\mathbb{R}' } }, chtml: { scale: 1.5 }, options: { lazyMargin: '400px' } })
  const html = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/math/mathjax.pug'), { theme, url_for: value => value })
  const window = {}
  const article = { querySelector: () => null, querySelectorAll: () => [], isConnected: true }
  vm.runInNewContext(html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1], { window, document: { readyState: 'complete', getElementById: () => article }, dragonfly: { pageSignal: new AbortController().signal, addGlobalFn () {}, addPageFn () {}, getScript: () => new Promise(() => {}) } })
  assert.equal(window.MathJax.loader.load[0], '[tex]/physics')
  assert.equal(window.MathJax.output.font, 'mathjax-tex')
  assert.equal(window.MathJax.tex.macros.R, '\\mathbb{R}')
  assert.equal(window.MathJax.chtml.scale, 1.5)
  assert.equal(window.MathJax.options.lazyMargin, '400px')
  assert.ok(!window.MathJax.loader.load.includes('[tex]/mhchem'))
  assert.deepEqual(Array.from(window.MathJax.tex.autoload.mhchem), [])
})

test('MathJax chemistry augments custom packages and repeated initialization does not typeset again', async () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.asset = { mathjax: '/mathjax.js' }
  Object.assign(theme.math.mathjax, { mhchem: true, loader: { load: ['[tex]/physics'] }, tex: { packages: { '[+]': ['physics'] } } })
  const html = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/math/mathjax.pug'), { theme, url_for: value => value })
  const script = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]
  let retry, typesets = 0, downloads = 0
  const article = { querySelector: () => null, querySelectorAll: () => [], isConnected: true }
  const context = { document: { readyState: 'complete', getElementById: () => article }, console,
    dragonfly: {
      pageSignal: new AbortController().signal,
      addGlobalFn () {}, addPageFn: (_, fn) => { retry = fn },
      getScript: async () => {
        downloads++
        assert.deepEqual(Array.from(context.MathJax.loader.load), ['[tex]/physics', '[tex]/mhchem'])
        assert.deepEqual(Array.from(context.MathJax.tex.packages['[+]']), ['physics', 'mhchem'])
        Object.assign(context.MathJax, { startup: { promise: Promise.resolve() }, typesetClear () {}, typesetPromise: async () => { typesets++ } })
      }
    }
  }
  context.window = context
  vm.runInNewContext(script, context)
  await new Promise(resolve => setImmediate(resolve))
  await Promise.all([retry(), retry()])
  assert.equal(typesets, 1)
  assert.equal(downloads, 1)
})

test('minisearch core supports CJK, C++, fuzzy Latin typos, literal title escaping and safe URLs', async () => {
  const { pathToFileURL } = require('node:url')
  const { createMiniSearchIndex, searchMiniIndex } = await import(pathToFileURL(path.resolve(__dirname, '../browser/search/minisearch-core.js')).href)
  const index = createMiniSearchIndex([
    { title: 'vector<int> & "example"', content: '使用内存安全与 use-after-free 分析 C++ 模板与 café', headings: '内存安全', tags: ['C++'], categories: ['计算机'], url: '/post/c%23-guide/' },
    { title: 'Linux 声卡优化', content: 'Linux ALSA 配置与 algorithm 指南', headings: '', tags: ['Linux'], categories: [], url: '/linux/' },
    { title: 'vector', content: '', url: 'javascript:alert(1)' },
    { title: 'vector empty', content: '', url: '   ' },
    { title: 'vector bad', content: '', url: 'http://[' }
  ])
  const vec = searchMiniIndex(index, 'vector')
  assert.equal(vec.length, 1)
  assert.ok(vec[0].titleHtml.includes('&lt;int&gt; &amp; &quot;example&quot;'))
  assert.ok(!vec[0].titleHtml.includes('<int>'))
  assert.ok(vec[0].href.includes('/post/c%23-guide/'), 'encoded # in URL path must remain intact')

  assert.equal(searchMiniIndex(index, '内存').length, 1)
  const singleHan = searchMiniIndex(index, '全')
  assert.equal(singleHan.length, 1)
  assert.ok(singleHan[0].snippetsHtml.includes('<mark class="search-keyword">全</mark>与'), 'single-char CJK query must not highlight adjacent char')
  assert.equal(searchMiniIndex(index, 'café').length, 1)
  assert.equal(searchMiniIndex(index, 'C++').length, 1)
  assert.equal(searchMiniIndex(index, 'use-after-free').length, 1)
  const fuzzyLinux = searchMiniIndex(index, 'linuz')
  assert.equal(fuzzyLinux.length, 1)
  assert.ok(fuzzyLinux[0].href.includes('linux'), 'fuzzy match should pass matched term to highlight param')
  assert.equal(searchMiniIndex(index, 'algortihm').length, 1)
  assert.equal(searchMiniIndex(index, 'unlikely-zzzz"><img src=x>').length, 0)
})

test('pagefind generator emits bundle files, excludes encrypted content and shuts down cleanly', async () => {
  const zlib = require('node:zlib')
  const { generatePagefind } = require('../scripts/generators/search')
  const files = await generatePagefind({
    posts: [
      {
        title: 'Public Post',
        path: 'article/public/',
        content: '<h2 id="intro">简介<a class="header-anchor" href="#intro">#</a></h2><p>Pagefind 中文测试内容</p>' +
          '<div class="tab-item-content" hidden>TabTwoText</div>' +
          '<div hidden>HiddenNoiseText</div>' +
          '<div class="gallery-items">[{"url":"https://gallery.noise/1.jpg"}]</div>',
        tags: [{ name: 'Linux' }],
        categories: []
      },
      { title: 'Locked Post', path: 'article/locked/', encrypt: true, content: 'super-secret-body-token', tags: [], categories: [] }
    ],
    pages: []
  }, {
    config: { root: '/', language: ['zh-CN', 'en'] },
    theme: { config: { search: { use: 'pagefind', pagefind: { bundle_path: 'pagefind', field: 'post' } } } }
  })
  const paths = new Set(files.map(f => f.path))
  assert.ok(paths.has('pagefind/pagefind.js'))
  assert.ok(paths.has('pagefind/pagefind-entry.json'))
  const entry = JSON.parse(files.find(f => f.path === 'pagefind/pagefind-entry.json').data.toString('utf8'))
  assert.ok(entry.languages['zh-cn'], 'array language must resolve primary zh-cn for Pagefind')
  const fragments = files
    .filter(f => f.path.endsWith('.pf_fragment'))
    .map(f => zlib.gunzipSync(f.data).toString('utf8'))
    .join('\n')
  assert.ok(fragments.includes('Pagefind'))
  assert.ok(fragments.includes('TabTwoText'))
  assert.ok(!fragments.includes('HiddenNoiseText'))
  assert.ok(!fragments.includes('gallery.noise'))
  assert.ok(!fragments.includes('super-secret-body-token'))
})

test('series 在禁用标签插件或含草稿时安全处理侧栏卡片与标签输出', () => {
  const defaults = require('../scripts/common/default_config')
  const theme = structuredClone(defaults)
  theme.series.enable = false
  theme.aside.card_post_series.enable = true
  const posts = [
    { title: 'Published <1>', path: 'p1/', series: 'S1', published: true, date: new Date('2026-01-01'), cover: '/img/a.jpg', cover_type: 'img' },
    { title: 'Draft', path: 'p2/', series: 'S1', published: false, date: new Date('2026-01-02') }
  ]
  const hexoMock = {
    theme: { config: theme },
    model: () => ({ toArray: () => posts }),
    log: { warn () {} },
    extend: {
      filter: { register: (_, fn) => fn() },
      tag: { register () {} },
      helper: { register: (_, fn) => { hexoMock.helperFn = fn } }
    }
  }
  load('scripts/tag/series.js', hexoMock)
  load('scripts/helpers/series.js', hexoMock)
  const groups = hexoMock.helperFn.call({ theme, site: { posts } })
  assert.equal(groups.S1.length, 1)
  assert.equal(groups.S1[0].cover, '/img/a.jpg')
  // 空系列在模板中不崩溃。
  const html = require('pug').renderFile(path.resolve(__dirname, '../layout/includes/widget/card_post_series.pug'), {
    theme, page: { series: 'Missing' }, config: { date_format: 'YYYY-MM-DD' },
    groupPosts: () => groups,
    fragment_cache: (_, fn) => fn(), _p: k => k, url_for: v => v
  })
  assert.equal(html, '')
})

test('tabs、timeline、chartjs 兼容 CRLF 换行，gallery 转义 JSON 内容', () => {
  const tags = {}
  const hexoMock = {
    render: { renderSync: ({ text }) => `<p>${text.trim()}</p>` },
    log: { warn () {} },
    extend: { tag: { register: (name, fn) => { tags[name] = fn } } }
  }
  load('scripts/tag/tabs.js', hexoMock)
  load('scripts/tag/timeline.js', hexoMock)
  load('scripts/tag/chartjs.js', hexoMock)
  load('scripts/tag/gallery.js', hexoMock)

  const tabsHtml = tags.tabs(['demo'], '<!-- tab A -->\r\nhello\r\n<!-- endtab -->')
  assert.ok(tabsHtml.includes('hello'))
  const tlHtml = tags.timeline(['标题'], '<!-- timeline 2026 -->\r\n内容\r\n<!-- endtimeline -->')
  assert.ok(tlHtml.includes('2026') && tlHtml.includes('内容'))
  const chartHtml = tags.chartjs(['80, false, c1'], '<!-- chart -->\r\n{}\r\n<!-- endchart -->')
  assert.ok(!chartHtml.includes('chartjs-abreast'))
  const galleryHtml = tags.gallery([], '![</div><img src=x>](https://example.test/a.jpg)')
  assert.ok(!galleryHtml.includes('<img src=x>'))
  assert.ok(galleryHtml.includes('&lt;img src&#x3D;x&gt;'))
})

test('inject_head_js 保留 darkmode.start 为 0 并避免未定义颜色', () => {
  let helper
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.darkmode = { enable: true, button: true, auto_change: 2, start: 0, end: 18 }
  theme.theme_color = { enable: true }
  load('scripts/helpers/inject_head_js.js', {
    theme: { config: theme },
    extend: { helper: { register: (_, fn) => { helper = fn } } }
  })
  const output = helper.call({ theme })
  assert.ok(output.includes('0 < 18'))
  assert.ok(!output.includes("'undefined'"))
})

test('mermaid、chartjs 与 newest-comments 模板输出按需 ESM 挂载配置而非内联脚本', () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.asset = {
    mermaid_runtime: '/js/mermaid.js', mermaid: '/mermaid.min.js',
    chartjs_runtime: '/js/chartjs.js', chartjs: '/chart.umd.js',
    newest_comments: '/js/newest-comments.js', twikoo: '/twikoo.js'
  }
  theme.comments.use = ['Artalk']
  theme.comments.artalk = { server: 'https://atk.test', site: 'Blog', option: { gravatar: { mirror: 'https://cravatar.cn/avatar/', params: 'mp' } } }

  const mermaidHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/math/mermaid.pug'), { theme, url_for: v => v })
  assert.ok(mermaidHtml.includes('data-dragonfly-module="mermaid_runtime"'))
  assert.ok(mermaidHtml.includes('data-mermaid-src="/mermaid.min.js"'))
  assert.ok(!mermaidHtml.includes('attachMermaidViewerButton'))

  const chartjsHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/math/chartjs.pug'), { theme, url_for: v => v })
  assert.ok(chartjsHtml.includes('data-dragonfly-module="chartjs_runtime"'))
  assert.ok(chartjsHtml.includes('data-chartjs-src="/chart.umd.js"'))
  assert.ok(!chartjsHtml.includes('applyThemeDefaultsConfig'))

  const newestHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/newest-comments/index.pug'), { theme, url_for: v => v, _p: k => k })
  assert.ok(newestHtml.includes('data-dragonfly-module="newest_comments"'))
  const cfg = JSON.parse(newestHtml.match(/data-newest-comments-config="([^"]+)"/)[1].replace(/&quot;/g, '"'))
  assert.equal(cfg.provider.type, 'artalk')
  assert.equal(cfg.provider.avatarCdn, 'https://cravatar.cn/avatar/')
})

test('preconnect 滤波器将预连接插在 viewport 之后并排在样式表前', () => {
  let filterFn
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.asset = { main_css: '/css/index.css', fontawesome: 'https://cdn.test/fa.css' }
  load('scripts/filters/preconnect.js', {
    config: { url: 'https://blog.test' },
    theme: { config: theme },
    extend: { filter: { register: (_, fn) => { filterFn = fn } } }
  })
  const input = '<html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="https://cdn.test/fa.css"></head></html>'
  const out = filterFn(input)
  const preIdx = out.indexOf('<link rel="preconnect" href="https://cdn.test" crossorigin>')
  const vpIdx = out.indexOf('<meta name="viewport"')
  const cssIdx = out.indexOf('<link rel="stylesheet" href="https://cdn.test/fa.css">')
  assert.ok(preIdx > vpIdx && preIdx < cssIdx)

  // 延迟组件（灯箱/图表/瀑布流/懒加载评论）不抢占首屏预连接；首屏图片预加载使用无 crossorigin 预连接。
  theme.comments.lazyload = true
  theme.asset = {
    main_css: '/css/index.css',
    photoswipe: 'https://lazy.test/pswp.js',
    egjs_infinitegrid: 'https://lazy.test/ig.js',
    echarts: 'https://lazy.test/echarts.js',
    waline_js: 'https://comment.test/waline.js',
    swup: 'https://swup.test/swup.js'
  }
  const lazyHtml = '<html><head><meta name="viewport" content="width=device-width">' +
    '<link rel="preload" as="image" href="https://img.test/hero.webp" fetchpriority="high">' +
    '<script>const GLOBAL_CONFIG={lightboxSrc:"https://lazy.test/pswp.js",infinitegrid:{js:"https://lazy.test/ig.js"}}</script>' +
    '<script data-echarts-src="https://lazy.test/echarts.js" data-navigation=\'{"swup":"https://swup.test/swup.js"}\'></script>' +
    '<script>import("https://comment.test/waline.js")</script>' +
    '</head></html>'
  const lazyOut = filterFn(lazyHtml)
  assert.ok(lazyOut.includes('<link rel="preconnect" href="https://img.test">'))
  assert.ok(!lazyOut.includes('<link rel="preconnect" href="https://img.test" crossorigin>'))
  assert.ok(lazyOut.includes('<link rel="preconnect" href="https://swup.test" crossorigin>'))
  assert.ok(!lazyOut.includes('https://lazy.test"'))
  assert.ok(!lazyOut.includes('https://comment.test"'))
})

test('评论默认开启视口懒加载并并行拉取样式与脚本，Artalk 投票图标兼容内联 SVG', async () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  assert.equal(theme.comments.lazyload, true)
  theme.comments.use = ['Waline']
  theme.comments.count = true
  theme.comments.waline.pageview = true
  theme.asset = { waline_css: 'https://cdn.test/waline.css', waline_js: 'https://cdn.test/waline.js' }
  const walineHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/comments/waline.pug'), { theme, url_for: v => v })
  assert.ok(walineHtml.includes('dragonfly.loadComment(document.getElementById(\'waline-wrap\')'))
  assert.ok(walineHtml.includes('Promise.all(['))
  assert.ok(walineHtml.includes('pageview: false'))
  assert.ok(walineHtml.includes('comment: false'))

  theme.comments.use = ['Artalk']
  theme.comments.artalk.vote = true
  theme.asset = { artalk_css: 'https://cdn.test/artalk.css', artalk_js: 'https://cdn.test/artalk.js' }
  const { resolveFaIcon, renderInlineSvg } = require('../scripts/common/icons')
  const renderFaIcon = cls => `<i class="${cls} df-svg-icon">${renderInlineSvg(resolveFaIcon(cls))}</i>`
  const artalkHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/comments/artalk.pug'), { theme, url_for: v => v, renderFaIcon })
  assert.ok(artalkHtml.includes('Promise.all(['))
  assert.ok(artalkHtml.includes('fa-thumbs-up df-svg-icon'))
  assert.ok(artalkHtml.includes('fa-thumbs-down df-svg-icon'))
})

test('inject_head_js 在 meta[name="theme-color"] 被替换后仍能通过 syncThemeColor 与 setTheme 同步', () => {
  let helper
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.darkmode = { enable: true, button: true, auto_change: 0 }
  theme.theme_color = { enable: true, meta_theme_color_light: '#ffffff', meta_theme_color_dark: '#0d0d0d' }
  load('scripts/helpers/inject_head_js.js', {
    theme: { config: theme },
    extend: { helper: { register: (_, fn) => { helper = fn } } }
  })
  let meta = { attrs: { content: '#ffffff' }, setAttribute (k, v) { this.attrs[k] = v } }
  const context = {
    addEventListener () {}, AbortController, AbortSignal, console,
    navigator: { userAgent: 'Linux' },
    localStorage: { getItem: key => key === 'theme' ? JSON.stringify({ value: 'dark' }) : null, setItem () {}, removeItem () {} },
    document: {
      documentElement: { dataset: {} },
      querySelector: selector => selector === 'meta[name="theme-color"]' ? meta : null
    }
  }
  context.window = context
  vm.runInNewContext(helper.call({ theme }).replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''), context)
  assert.equal(meta.attrs.content, '#0d0d0d')
  meta = { attrs: { content: '#ffffff' }, setAttribute (k, v) { this.attrs[k] = v } }
  context.dragonfly.syncThemeColor()
  assert.equal(meta.attrs.content, '#0d0d0d')
  context.dragonfly.activateLightMode()
  assert.equal(meta.attrs.content, '#ffffff')
})

test('inject_head_js 支持 darkmode.transition 三种模式并在减少动态效果或无 View Transitions 时安全回退', async () => {
  const runSwitch = (transitionMode, { hasVt = true, reduced = false } = {}) => {
    let helper
    const theme = structuredClone(require('../scripts/common/default_config'))
    theme.darkmode = { enable: true, button: true, auto_change: false, transition: transitionMode }
    load('scripts/helpers/inject_head_js.js', {
      theme: { config: theme },
      extend: { helper: { register: (_, fn) => { helper = fn } } }
    })
    let vtCalls = 0
    let animated = null
    const classes = new Set()
    const docEl = {
      dataset: { theme: 'light' },
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: () => {} },
      get offsetHeight () { return 100 },
      animate: (kf, opts) => { animated = { kf, opts } }
    }
    const context = {
      innerWidth: 1200,
      innerHeight: 800,
      matchMedia: () => ({ matches: reduced }),
      requestAnimationFrame: fn => { fn(); return 1 },
      cancelAnimationFrame: () => {},
      addEventListener () {}, AbortController, AbortSignal, console,
      navigator: { userAgent: 'Linux' },
      localStorage: { getItem: () => null, setItem () {}, removeItem () {} },
      document: {
        body: {},
        documentElement: docEl,
        getElementById: () => null,
        querySelector: () => null,
        ...(hasVt ? {
          startViewTransition: cb => {
            vtCalls++
            cb()
            return { ready: Promise.resolve(), finished: Promise.resolve() }
          }
        } : {})
      }
    }
    context.window = context
    vm.runInNewContext(helper.call({ theme }).replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''), context)
    context.dragonfly.switchTheme('dark', { clientX: 1100, clientY: 700 })
    return { docEl, vtCalls, get animated () { return animated }, classes }
  }

  const fadeRes = runSwitch('fade')
  assert.equal(fadeRes.docEl.dataset.theme, 'dark')
  assert.equal(fadeRes.vtCalls, 1)
  assert.equal(fadeRes.animated, null)

  const rippleRes = runSwitch('ripple')
  await Promise.resolve()
  assert.equal(rippleRes.docEl.dataset.theme, 'dark')
  assert.equal(rippleRes.vtCalls, 1)
  assert.ok(rippleRes.animated?.kf?.clipPath?.[0].includes('1100px 700px'))

  const noneRes = runSwitch('none')
  assert.equal(noneRes.docEl.dataset.theme, 'dark')
  assert.equal(noneRes.vtCalls, 0)

  const reducedRes = runSwitch('ripple', { reduced: true })
  assert.equal(reducedRes.docEl.dataset.theme, 'dark')
  assert.equal(reducedRes.vtCalls, 0)

  const fallbackRes = runSwitch('fade', { hasVt: false })
  assert.equal(fallbackRes.docEl.dataset.theme, 'dark')
  assert.equal(fallbackRes.vtCalls, 0)
})

test('内置样式编译无条件引入 tags/*，剧透样式覆盖独立页面且零 Stylus 残留', () => {
  const { compileStyles } = require('../scripts/common/styles')
  const { css, warnings, imports } = compileStyles({ hexoConfig: { syntax_highlighter: 'shiki' }, themeConfig: {} })
  assert.equal(warnings.length, 0)
  assert.ok(imports.includes('tags/note.css') && imports.includes('tags/tabs.css'))
  assert.ok(css.includes('#article-container span.spoiler'))
  assert.ok(!/hexo-config\(|unquote\(|addBorderRadius/.test(css))
})

test('safeUrl 对空串/空白与危险协议返回回退值', async () => {
  const { safeUrl } = await import('../browser/shared/html.js')
  const prevLocation = globalThis.location
  globalThis.location = { origin: 'https://example.test' }
  try {
    assert.equal(safeUrl('', '#'), '#')
    assert.equal(safeUrl('   ', ''), '')
    assert.equal(safeUrl(null, '#'), '#')
    assert.equal(safeUrl('javascript:alert(1)', '#'), '#')
    assert.equal(safeUrl('/post/', '#'), 'https://example.test/post/')
    assert.equal(safeUrl('https://other.test/a', '#'), 'https://other.test/a')
  } finally {
    if (prevLocation === undefined) delete globalThis.location
    else globalThis.location = prevLocation
  }
})

test('shuoshuo、flink、newest-comments、cloudTags 与 series 边界回归', () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.asset = { shuoshuo_runtime: '/shuoshuo.js', newest_comments: '/newest.js' }
  theme.comments.use = ['Artalk']
  theme.comments.artalk = { server: 'https://artalk.test/', site: 'blog', option: null }
  theme.media.lazyload = { enable: true, field: 'site' }
  theme.avatar.img = '/img/avatar.png'

  // shuoshuo.pug 仅输出原生懒加载配置并传递 i18n 评论标签。
  const shuoshuoHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/page/shuoshuo.pug'), {
    theme,
    config: { timezone: 'Asia/Shanghai', author: 'Test' },
    page: { shuoshuo_url: '/shuoshuo.json', comments: true },
    site: { data: {} },
    url_for: v => (v == null ? '/null' : v),
    _p: k => k === 'comment' ? 'Comment' : k,
    __: k => k,
    partial: () => '<div>comment</div>',
    shuoshuoFN: () => [],
    safeJSON: JSON.stringify
  })
  const ssCfg = JSON.parse(shuoshuoHtml.match(/data-shuoshuo-config="([^"]+)"/)[1].replace(/&quot;/g, '"'))
  assert.deepEqual(ssCfg.lazyload, { enable: true, field: 'site' })
  assert.equal(ssCfg.commentLabel, 'Comment')

  // newest-comments 去除 Artalk server 末尾斜杠。
  const newestHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/newest-comments/index.pug'), {
    theme, url_for: v => v, _p: k => k
  })
  const ncCfg = JSON.parse(newestHtml.match(/data-newest-comments-config="([^"]+)"/)[1].replace(/&quot;/g, '"'))
  assert.equal(ncCfg.provider.server, 'https://artalk.test')

  // flink 静态分支转义 HTML 并拒绝 javascript: 协议与空值回退。
  const flinkHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/page/flink.pug'), {
    theme,
    page: { content: '', random: false, flink_url: false },
    site: {
      data: {
        link: [{
          class_name: 'Friends',
          class_desc: '<script>x</script>',
          link_list: [{ name: '<b>Bob</b>', link: 'javascript:alert(1)', avatar: '', descr: '"hi"' }]
        }]
      }
    },
    markdown: s => `<h2>${s}</h2>`,
    url_for: v => v,
    safeJSON: JSON.stringify
  })
  assert.ok(!flinkHtml.includes('<script>x</script>'))
  assert.ok(!flinkHtml.includes('javascript:alert'))
  assert.ok(flinkHtml.includes('href="#"'))
  assert.ok(flinkHtml.includes('&lt;b&gt;Bob&lt;/b&gt;'))
  assert.ok(flinkHtml.includes(`src="${theme.media.error_img.flink}"`))

  // cloudTags 支持 order: 'desc' 且先排序再 limit。
  let cloudTagsHelper
  load('scripts/helpers/page.js', {
    config: { archive_dir: 'archives' },
    theme: { config: theme },
    extend: { helper: { register: (name, fn) => { if (name === 'cloudTags') cloudTagsHelper = fn } } }
  })
  const cloudHtml = cloudTagsHelper.call({ url_for: v => v }, {
    source: [
      { name: 'Small', path: '/t/s', length: 1 },
      { name: 'Mid', path: '/t/m', length: 5 },
      { name: 'Big', path: '/t/b', length: 10 }
    ],
    order_by: 'length',
    order: 'desc',
    limit: 2,
    minfontsize: 1,
    maxfontsize: 2,
    unit: 'em'
  })
  assert.ok(cloudHtml.indexOf('Big') !== -1 && cloudHtml.indexOf('Mid') !== -1 && !cloudHtml.includes('Small'))
  assert.ok(cloudHtml.indexOf('Big') < cloudHtml.indexOf('Mid'))

  // series 标签在无 before_generate 预构建且含无标题/无日期文章时不崩溃。
  let seriesTag
  load('scripts/tag/series.js', {
    config: { url: 'https://example.test', root: '/' },
    theme: { config: { series: { enable: true, order_by: 'title', order: 1, number: false }, aside: { card_post_series: { enable: false } } } },
    model: () => ({
      toArray: () => [
        { series: 'Guide', title: undefined, path: 'a/', date: null },
        { series: 'Guide', title: 'Alpha', path: 'b/', date: new Date('2026-01-01') }
      ]
    }),
    log: { warn () {} },
    extend: {
      filter: { register () {} },
      tag: { register: (name, fn) => { if (name === 'series') seriesTag = fn } }
    }
  })
  const seriesHtml = seriesTag.call({ series: 'Guide' }, [])
  assert.ok(seriesHtml.includes('Alpha'))
})

test('aside_categories、findArchivesTitle、aside_archives、navigation、代码高亮切换与边界模板回归', () => {
  const pug = require('pug')
  const theme = structuredClone(require('../scripts/common/default_config'))
  const helpers = {}
  load('scripts/helpers/aside_categories.js', { extend: { helper: { register: (name, fn) => { helpers[name] = fn } } } })
  load('scripts/helpers/aside_archives.js', { extend: { helper: { register: (name, fn) => { helpers[name] = fn } } } })
  load('scripts/helpers/page.js', {
    config: { archive_dir: 'archives' },
    theme: { config: theme },
    extend: { helper: { register: (name, fn) => { helpers[name] = fn } } }
  })

  // aside_categories: expand: true 应将 expand 类写在 <a> 上且支持多级嵌套；expand: none 不加 expandBtn。
  const cats = [
    { _id: 'c1', name: 'Tech', path: 'categories/tech/', length: 3 },
    { _id: 'c2', name: 'CS', path: 'categories/tech/cs/', length: 2, parent: 'c1' },
    { _id: 'c3', name: 'Linux', path: 'categories/tech/cs/linux/', length: 1, parent: 'c2' }
  ]
  const catCtx = { config: { category_dir: 'categories' }, site: { categories: cats }, url_for: v => '/' + v, _p: k => k }
  const expandedHtml = helpers.aside_categories.call(catCtx, cats, { expand: true })
  assert.ok(expandedHtml.includes('expandBtn'))
  assert.ok(expandedHtml.includes('class="card-category-list-link expand"'))
  assert.ok(!expandedHtml.includes('fa-caret-left expand'))
  assert.equal((expandedHtml.match(/class="card-category-list-item parent"/g) || []).length, 2)
  const noneHtml = helpers.aside_categories.call(catCtx, cats, { expand: 'none' })
  assert.ok(!noneHtml.includes('expandBtn'))

  // findArchivesTitle 兼容带 "|| 图标" 的菜单项。
  const archiveTitle = helpers.findArchivesTitle.call(
    { url_for: v => '/' + v, _p: () => 'Archives' },
    {},
    { '时间轴': '/archives/ || fas fa-archive' },
    () => ''
  )
  assert.equal(archiveTitle, '时间轴')

  // aside_archives 兼容数组形式的 config.language。
  const mockDate = {
    year: () => 2026,
    month: () => 0,
    clone () { return this },
    tz () { return this },
    locale (l) { this._locale = l; return this },
    format () { return '2026-01' }
  }
  const archiveHtml = helpers.aside_archives.call({
    config: { archive_dir: 'archives', timezone: 'Asia/Shanghai', language: ['zh-CN', 'en'] },
    page: {},
    site: { posts: [{ date: mockDate }] },
    url_for: v => '/' + v,
    _p: k => k
  }, { type: 'monthly', format: 'YYYY-MM' })
  assert.ok(archiveHtml.includes('2026-01'))
  assert.equal(mockDate._locale, 'zh-cn')

  // navigation.pug 子路径部署下对已含 root 的 exclude 不产生双倍 root。
  theme.navigation = { enable: true, cache: true, preload: false, timeout: 10000, exclude: ['/policy/', '/blog/custom/'] }
  theme.asset = { navigation: '/nav.js', swup_scripts: '/s.js', swup: '/swup.js', swup_head: '/h.js', swup_a11y: '/a.js', swup_preload: '/p.js' }
  const navHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/navigation.pug'), {
    theme,
    config: { root: '/blog/' },
    url_for: v => '/blog/' + String(v).replace(/^\/+/, '')
  })
  const navCfg = JSON.parse(navHtml.match(/data-navigation="([^"]+)"/)[1].replace(/&quot;/g, '"'))
  assert.deepEqual(navCfg.exclude, ['/blog/policy/', '/blog/custom/'])

  // PWA 与 Stylus 已彻底移除；head/config.pug 与 styles.js 支持 highlight.js 与 shiki 无缝切换。
  assert.equal(theme.pwa, undefined)
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../layout/includes/head/pwa.pug')))
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../layout/includes/third-party/prismjs.pug')))
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../scripts/events/stylus.js')))
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../source/css')))
  assert.ok(!fs.existsSync(path.resolve(__dirname, '../LICENSES/normalize-MIT.txt')))
  const headTpl = fs.readFileSync(path.resolve(__dirname, '../layout/includes/head.pug'), 'utf8')
  assert.ok(!headTpl.includes('pwa.pug'))

  const renderHeadConfig = syntaxHighlighter => pug.renderFile(path.resolve(__dirname, '../layout/includes/head/config.pug'), {
    theme: { ...theme, asset: { ...theme.asset, egjs_infinitegrid: '/ig.js' } },
    config: { root: '/', title: 'Demo', author: 'Neon', syntax_highlighter: syntaxHighlighter, highlight: { enable: true } },
    url_for: v => v,
    _p: k => k,
    safeJSON: JSON.stringify
  })
  assert.ok(renderHeadConfig('highlight.js').includes('"plugin":"highlight.js"'))
  assert.ok(renderHeadConfig('shiki').includes('"plugin":"shiki"'))
  assert.ok(renderHeadConfig('shiki').includes('"mac_style":false'))

  const { compileStyles, adjustColor } = require('../scripts/common/styles')
  assert.equal(adjustColor('#49B1F5', { lightenPct: 50 }), '#a4d8fa')
  assert.equal(adjustColor('#428bca', { spin: -10, lightenPct: 91 }), '#eef7fa')
  const hlBuild = compileStyles({
    hexoConfig: { syntax_highlighter: 'highlight.js', highlight: { enable: true, line_number: true }, language: ['zh-CN'] },
    themeConfig: {
      code_blocks: { highlight: { theme: 'darker' }, mac_style: true, height_limit: 180, fullpage: true },
      theme_color: { enable: true, main: '#336699' },
      appearance: { rounded_corners: false, preloader: true },
      aside: { position: 'left', card_recent_post: { sort_order: 2 } },
      article_style: { link: { enable: true, external_icon: true }, note: { light_bg_offset: -5 } }
    }
  })
  assert.equal(hlBuild.warnings.length, 0)
  assert.ok(hlBuild.imports.includes('highlight/hljs.css') && !hlBuild.imports.includes('highlight/shiki.css'))
  assert.match(hlBuild.css, /--theme-color:\s*#336699/)
  assert.match(hlBuild.css, /--radius-scale:\s*0/)
  assert.ok(hlBuild.css.includes('.mac-style'))
  assert.ok(hlBuild.css.includes('.card-recent-post{order:2}'))

  const shikiBuild = compileStyles({
    hexoConfig: { syntax_highlighter: 'shiki', language: ['zh-TW'] },
    themeConfig: {
      cdn: { development: true },
      code_blocks: { shiki: { background: { light: '#f6f8fa', dark: '#171717' } } }
    }
  })
  assert.equal(shikiBuild.warnings.length, 0)
  assert.ok(shikiBuild.imports.includes('highlight/shiki.css') && !shikiBuild.imports.includes('highlight/hljs.css'))
  assert.ok(shikiBuild.css.includes('PingFang TC'))
  assert.ok(shikiBuild.css.includes('--hl-bg: #f6f8fa'))
  assert.ok(shikiBuild.css.includes('--hl-bg: #171717'))
  assert.ok(shikiBuild.css.includes('sourceMappingURL'))

  // 404.pug 无图时不渲染 /null；config_site.pug 对说说页禁用 isToc；rightside.pug 裁剪空格并在无隐藏项时隐藏齿轮。
  const err404 = pug.renderFile(path.resolve(__dirname, '../layout/includes/page/404.pug'), {
    theme: { error_404: { background: null, subtitle: 'Not Found' }, banner: { default: null } },
    url_for: v => (v == null ? '/null' : v),
    _p: k => k
  })
  assert.ok(!err404.includes('/null'))

  const ssSite = pug.renderFile(path.resolve(__dirname, '../layout/includes/head/config_site.pug'), {
    theme: { code_blocks: { shrink: 'none' }, aside: { enable: true }, toc: { post: true, page: true } },
    page: { type: 'shuoshuo', content: '<h2>Hi</h2>' },
    globalPageType: 'page',
    pageTitle: 'Notes',
    toc: () => '<ol><li>Hi</li></ol>',
    safeJSON: JSON.stringify
  })
  assert.ok(ssSite.includes('isToc: false'))
  assert.ok(ssSite.includes('pageType: "shuoshuo"'))

  const rsHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/rightside.pug'), {
    theme: {
      post: { readmode: true },
      darkmode: { enable: false, button: false },
      aside: { enable: false, button: false },
      rightside: {
        item_order: { enable: true, hide: ' readmode ', show: ' toc ' },
        config_animation: false
      }
    },
    page: {},
    globalPageType: 'page',
    showToc: false,
    commentsJsLoad: false,
    _p: k => k
  })
  assert.ok(!rsHtml.includes('id="rightside-config"'))

  // flink 标签面对空 YAML 不崩溃。
  let flinkTag
  load('scripts/tag/flink.js', {
    theme: { config: { media: { error_img: { flink: '/404.gif' } } } },
    render: { renderSync: () => null },
    extend: { tag: { register: (_, fn) => { flinkTag = fn } } }
  })
  assert.equal(flinkTag([], ''), '<div class="flink"></div>')

  // inject_head_js 在 localStorage 抛出 SecurityError 时不中断后续初始化。
  let headJsHelper
  const headTheme = structuredClone(require('../scripts/common/default_config'))
  headTheme.darkmode = { enable: true, button: true, auto_change: 0 }
  headTheme.aside = { enable: true, button: true }
  load('scripts/helpers/inject_head_js.js', {
    theme: { config: headTheme },
    extend: { helper: { register: (_, fn) => { headJsHelper = fn } } }
  })
  let appleAdded = false
  const restrictedCtx = {
    addEventListener () {}, AbortController, AbortSignal, console,
    navigator: { userAgent: 'Macintosh' },
    get localStorage () { throw new Error('SecurityError') },
    document: { documentElement: { dataset: {}, classList: { add: c => { if (c === 'apple') appleAdded = true }, toggle () {} } }, querySelector: () => null }
  }
  restrictedCtx.window = restrictedCtx
  vm.runInNewContext(headJsHelper.call({ theme: headTheme }).replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''), restrictedCtx)
  assert.equal(appleAdded, true)
})

test('搜索结果元信息渲染、分类标签检索对齐、内置顶部进度条与局部加载占位回归', async () => {
  const pug = require('pug')
  const zlib = require('node:zlib')
  const { renderSearchMeta } = await import('../browser/search/dialog.js')
  const { createMiniSearchIndex, searchMiniIndex } = await import('../browser/search/minisearch-core.js')

  // renderSearchMeta：渲染分类层级与标签、高亮命中词并转义特殊字符。
  assert.equal(renderSearchMeta([], [], ['test']), '')
  const metaHtml = renderSearchMeta(['Tech', 'CS<1>'], ['AlphaTag', 'Beta"Tag'], ['AlphaTag', 'Tech'])
  assert.ok(metaHtml.includes('class="search-result-meta"'))
  assert.ok(metaHtml.includes('class="search-meta-categories is-matched"'))
  assert.ok(metaHtml.includes('<mark class="search-keyword">Tech</mark>'))
  assert.ok(metaHtml.includes('CS&lt;1&gt;'))
  assert.ok(metaHtml.includes('class="search-meta-tag is-matched">#<mark class="search-keyword">AlphaTag</mark>'))
  assert.ok(metaHtml.includes('#Beta&quot;Tag'))
  assert.ok(!metaHtml.includes('<a '))

  // MiniSearch 检索结果应携带 categories、tags 与 highlightTerms。
  const docs = [{
    title: 'Dragonfly Guide',
    url: 'posts/guide/',
    categories: ['Tech', 'Blog'],
    tags: ['AlphaTag', 'Hexo'],
    headings: 'Intro',
    content: 'Plain content'
  }]
  const idx = createMiniSearchIndex(docs)
  const hits = searchMiniIndex(idx, 'AlphaTag', { topN: 1 })
  assert.equal(hits.length, 1)
  assert.deepEqual(hits[0].categories, ['Tech', 'Blog'])
  assert.deepEqual(hits[0].tags, ['AlphaTag', 'Hexo'])
  assert.ok(hits[0].highlightTerms.some(t => t.toLowerCase() === 'alphatag'))

  // Pagefind 生成器索引分类/标签并按 Front-matter 顺序写入 filter。
  const { generatePagefind } = require('../scripts/generators/search')
  const pfFiles = await generatePagefind({
    posts: [{
      title: 'PF Taxonomy Post',
      path: 'posts/pf-tax/',
      content: '<p>Body text only</p>',
      categories: [{ name: 'Tech' }, { name: 'Notes' }],
      tags: [{ name: 'ZTag' }, { name: 'ATag' }]
    }],
    pages: []
  }, {
    config: { root: '/', language: 'zh-CN' },
    theme: { config: { search: { use: 'pagefind', pagefind: { bundle_path: 'pagefind', field: 'post' } }, notice: { ai: { enable: false } } } }
  })
  const fragFile = pfFiles.find(f => f.path.endsWith('.pf_fragment'))
  assert.ok(fragFile, '应产出 Pagefind fragment 文件')
  const fragRaw = zlib.gunzipSync(fragFile.data).toString('utf8')
  const fragJson = JSON.parse(fragRaw.slice(fragRaw.indexOf('{')))
  assert.deepEqual(fragJson.filters.category, ['Tech', 'Notes'])
  assert.deepEqual(fragJson.filters.tag, ['ZTag', 'ATag'])
  assert.ok(fragJson.content.includes('ZTag') && fragJson.content.includes('Tech'))

  // 顶部细进度条模板：开启仅输出 #dragonfly-progress，不含全屏遮罩或 pace-js；关闭输出为空。
  const progressOn = pug.renderFile(path.resolve(__dirname, '../layout/includes/loading/index.pug'), {
    theme: { appearance: { preloader: true } }
  })
  assert.ok(progressOn.includes('id="dragonfly-progress"'))
  assert.ok(!progressOn.includes('loading-box') && !progressOn.includes('pace'))
  const progressOff = pug.renderFile(path.resolve(__dirname, '../layout/includes/loading/index.pug'), {
    theme: { appearance: { preloader: false } }
  })
  assert.equal(progressOff.trim(), '')

  // 局部加载指示器已替换为 .df-spinner 与 .aside-skeleton，无 FontAwesome 旋转图标残留。
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.asset = { minisearch: '/m.js', fuse: '/f.js', pagefind: '/p.js' }
  theme.aside.card_newest_comments.enable = true
  theme.comments.use = ['Waline']
  const newestCard = pug.renderFile(path.resolve(__dirname, '../layout/includes/widget/card_newest_comment.pug'), {
    theme, _p: k => k
  })
  assert.ok(newestCard.includes('class="aside-skeleton"'))
  assert.ok(!newestCard.includes('fa-spinner'))
  for (const name of ['minisearch', 'fuse', 'pagefind']) {
    const searchHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/search/dialog.pug'), {
      theme, searchProvider: name, url_for: v => v, _p: k => k
    })
    assert.ok(searchHtml.includes(`id="${name}-search"`))
    assert.ok(searchHtml.includes('df-spinner'))
    assert.ok(searchHtml.includes('search-clear-button'))
    assert.ok(searchHtml.includes('search-filters'))
    assert.ok(searchHtml.includes('search-footer'))
    assert.ok(!searchHtml.includes('fa-spinner'))
  }
})

test('本地搜索升级：小节锚点提取、MiniSearch 中文模糊级联与 Fuse.js 扩展检索', async () => {
  const { extractCleanText } = require('../scripts/common/search-content')
  const { generateFuse } = require('../scripts/generators/search')
  const { createMiniSearchIndex, searchMiniIndex, getMiniSearchFacets } = await import('../browser/search/minisearch-core.js')
  const { createFuseIndex, searchFuseIndex, getFuseFacets } = await import('../browser/search/fuse-core.js')

  // extractCleanText 应提取带 id 的非噪音标题并过滤 .header-anchor。
  const cleaned = extractCleanText('<h2 id="zh-fuzzy"><a class="header-anchor" href="#zh-fuzzy">#</a>中文模糊搜索</h2><p>正文内容</p><div class="post-notice"><h3 id="ignore-h">忽略</h3></div><h3 id="perf">性能优化</h3>')
  assert.deepEqual(cleaned.sections, [
    { id: 'zh-fuzzy', title: '中文模糊搜索' },
    { id: 'perf', title: '性能优化' }
  ])

  // generateFuse 应生成带 sections 的 search.json 且剥离加密正文与 indexing: false。
  const [fuseOut] = generateFuse({
    posts: [
      {
        title: '公开文章',
        path: 'posts/public/',
        content: '<h2 id="intro">简介</h2><p>全文检索实践</p>',
        categories: [{ name: '技术' }],
        tags: [{ name: '搜索' }]
      },
      {
        title: '加密文章',
        path: 'posts/secret/',
        content: '<div class="df-encrypt-box df-encrypt-post" data-encrypt-scope="post" data-encrypt-id="post"><script type="application/json" class="df-encrypt-payload">{"ct":"密文"}</script></div>',
        encrypt: true,
        categories: [{ name: '私密' }],
        tags: [{ name: '锁' }]
      },
      {
        title: '排除文章',
        path: 'posts/skip/',
        content: '<p>不应出现</p>',
        indexing: false
      }
    ],
    pages: []
  }, {
    config: { root: '/' },
    theme: { config: { encrypt: { noindex: false }, search: { use: 'fuse', fuse: { path: 'search.json', field: 'post' } }, notice: { ai: { enable: false } } } }
  })
  assert.equal(fuseOut.path, 'search.json')
  const parsedFuseDocs = JSON.parse(fuseOut.data)
  assert.equal(parsedFuseDocs.length, 2)
  assert.deepEqual(parsedFuseDocs[0].sections, [{ id: 'intro', title: '简介' }])
  assert.equal(parsedFuseDocs[1].encrypted, true)
  assert.equal(parsedFuseDocs[1].content, '')

  const sampleDocs = [
    {
      title: 'Hexo 博客搜索引擎搭建与中文模糊搜索',
      url: 'posts/search-guide/',
      categories: ['技术', '前端'],
      tags: ['Hexo', '搜索', '前端'],
      headings: '为什么需要本地搜索 中文模糊搜索原理',
      sections: [
        { id: 'why-local', title: '为什么需要本地搜索' },
        { id: 'zh-fuzzy', title: '中文模糊搜索原理' }
      ],
      content: '使用 MiniSearch 与 Fuse.js 实现前端本地全文检索，支持中文分词、拼写容错与小节锚点跳转。'
    },
    {
      title: '网站速度优化指北',
      url: 'posts/perf-guide/',
      categories: ['运维'],
      tags: ['性能'],
      headings: '静态资源压缩',
      sections: [{ id: 'compress', title: '静态资源压缩' }],
      content: '通过资源懒加载和分块加载提升网站访问速度，排查页面卡顿问题。'
    },
    {
      title: '编译器与操作系统原理入门',
      url: 'posts/cs-basics/',
      categories: ['计算机基础'],
      tags: ['系统', 'C++'],
      headings: '词法分析',
      sections: [{ id: 'lexer', title: '词法分析' }],
      content: '从零理解现代编译器前端、C++ 内存模型与操作系统调度。'
    }
  ]

  // MiniSearch 中文模糊级联、跨词连续子串、小节锚点与分类/标签过滤。
  const miniIdx = createMiniSearchIndex(sampleDocs)
  const miniFacets = getMiniSearchFacets(miniIdx)
  assert.ok(miniFacets.categories.includes('技术'))
  assert.ok(miniFacets.tags.includes('Hexo'))
  assert.equal(searchMiniIndex(miniIdx, '搜素引擎')[0]?.href.includes('/posts/search-guide/'), true)
  assert.equal(searchMiniIndex(miniIdx, '搜索引')[0]?.href.includes('/posts/search-guide/'), true)
  assert.equal(searchMiniIndex(miniIdx, '编缉器')[0]?.href.includes('/posts/cs-basics/'), true)
  assert.equal(searchMiniIndex(miniIdx, '操做系统')[0]?.href.includes('/posts/cs-basics/'), true)
  assert.equal(searchMiniIndex(miniIdx, '度优化')[0]?.href.includes('/posts/perf-guide/'), true)
  assert.equal(searchMiniIndex(miniIdx, '网站速度卡顿')[0]?.href.includes('/posts/perf-guide/'), true)
  const fuzzySecHits = searchMiniIndex(miniIdx, '模糊搜索')
  assert.ok(fuzzySecHits[0]?.subResults.some(s => s.href.includes('#zh-fuzzy')))
  assert.equal(searchMiniIndex(miniIdx, '', { category: '运维' }).length, 1)
  assert.equal(searchMiniIndex(miniIdx, '', { tag: 'C++' }).length, 1)

  // Fuse.js 模糊检索、扩展语法、小节锚点与分类/标签过滤。
  const fuseBundle = createFuseIndex(sampleDocs, { threshold: 0.35, minMatchCharLength: 1, useExtendedSearch: true })
  const fuseFacets = getFuseFacets(fuseBundle)
  assert.ok(fuseFacets.categories.includes('运维'))
  assert.equal(searchFuseIndex(fuseBundle, '搜素引擎')[0]?.href.includes('/posts/search-guide/'), true)
  assert.equal(searchFuseIndex(fuseBundle, '编缉器')[0]?.href.includes('/posts/cs-basics/'), true)
  assert.equal(searchFuseIndex(fuseBundle, "'搜索引擎 !编译器").length, 1)
  assert.equal(searchFuseIndex(fuseBundle, '编译器 !系统').length, 0)
  assert.equal(searchFuseIndex(fuseBundle, '搜索引擎 | 编译器').length, 2)
  const fuseSecHits = searchFuseIndex(fuseBundle, '模糊搜索')
  assert.ok(fuseSecHits[0]?.subResults.some(s => s.href.includes('#zh-fuzzy')))
  assert.equal(searchFuseIndex(fuseBundle, '', { category: '计算机基础' }).length, 1)
  assert.equal(searchFuseIndex(fuseBundle, '', { tag: 'Hexo' }).length, 1)
})

test('零依赖时区日期格式化与内置外链 nofollow 滤波器', () => {
  const { formatDateInTimezone } = require('../scripts/common/date')
  assert.equal(formatDateInTimezone('2026-01-01 12:00:00', 'Asia/Shanghai'), '2026-01-01T12:00:00+08:00')
  assert.equal(formatDateInTimezone(new Date('2026-07-01T12:00:00Z'), 'America/New_York'), '2026-07-01T12:00:00-04:00')
  assert.equal(formatDateInTimezone(new Date('2026-01-01T12:00:00Z'), 'America/New_York'), '2026-01-01T12:00:00-05:00')
  assert.equal(formatDateInTimezone('2026-03-08 03:30:00', 'America/New_York'), '2026-03-08T03:30:00-04:00')
  assert.equal(formatDateInTimezone('2026-01-01T12:00:00Z', 'UTC'), '2026-01-01T12:00:00Z')
  assert.equal(formatDateInTimezone('2026-01-01T12:00:00Z', ''), '2026-01-01T12:00:00.000Z')
  assert.equal(formatDateInTimezone('not-a-date', 'Asia/Shanghai'), null)

  const { addNofollow } = require('../scripts/common/nofollow')
  const html = '<a href="https://ext.example/doc" target="_blank" rel="noopener">Ext</a>' +
    '<a href="https://www.lynx3.me/about/">Self</a>' +
    '<a href="https://trusted.example/">Trusted</a>' +
    '<a href="/local/">Local</a>' +
    '<a href="https://ext.example/dup" rel="nofollow external noreferrer">Dup</a>' +
    '<pre><code><a href="https://code.example/">Code</a></code></pre>'
  const out = addNofollow(html, { siteUrl: 'https://www.lynx3.me', exclude: ['trusted.example'] })
  assert.ok(out.includes('href="https://ext.example/doc" target="_blank" rel="noopener external nofollow noreferrer"'))
  assert.ok(out.includes('<a href="https://www.lynx3.me/about/">Self</a>'))
  assert.ok(out.includes('<a href="https://trusted.example/">Trusted</a>'))
  assert.ok(out.includes('<a href="/local/">Local</a>'))
  assert.ok(out.includes('<a href="https://ext.example/dup" rel="nofollow external noreferrer">Dup</a>'))
  assert.ok(out.includes('<pre><code><a href="https://code.example/">Code</a></code></pre>'))
})

test('Shiki 构建期双主题高亮、语言按需预热与 Highlight.js 切换回归', async () => {
  const {
    extractCodeLanguages,
    ensureShikiLoaded,
    highlightShiki,
    disposeShiki
  } = require('../scripts/common/shiki')

  const extracted = extractCodeLanguages([
    '<!--\n```go\nfunc ignored() {}\n```\n-->',
    '```js mark:2',
    'const x = 1',
    '```',
    '~~~rust',
    'fn main() {}',
    '~~~',
    '{% codeblock demo.py lang:python %}',
    'print(1)',
    '{% endcodeblock %}',
    '```',
    'plain block',
    '```'
  ].join('\n'))
  assert.equal(extracted.hasCodeBlock, true)
  assert.deepEqual(extracted.langs.sort(), ['js', 'python', 'rust'])
  assert.deepEqual(extractCodeLanguages('No code here.'), { hasCodeBlock: false, langs: [] })

  const mockHexo = {
    config: { syntax_highlighter: 'shiki' },
    theme: {
      config: {
        code_blocks: {
          shiki: {
            themes: { light: 'material-theme-lighter', dark: 'material-theme-darker' },
            line_number: true,
            line_threshold: 0,
            tab_replace: '  ',
            exclude_languages: ['rawlang']
          }
        },
        charts: { mermaid: { enable: true, code_write: true } }
      }
    },
    log: { warn: () => {} }
  }

  try {
    await ensureShikiLoaded({ themes: ['material-theme-lighter', 'material-theme-darker'], langs: ['js', 'unknown-xyz-lang'], hexo: mockHexo })
    const jsHtml = highlightShiki('const a = "<tag>&";\n\treturn a + 1;', {
      lang: 'js',
      mark: [11],
      firstLine: 10,
      caption: '<span>demo.js</span>'
    }, mockHexo)
    assert.ok(jsHtml.startsWith('<figure class="highlight shiki js" data-lang="js" style="'))
    assert.ok(jsHtml.includes('--shiki-light:'))
    assert.ok(jsHtml.includes('--shiki-dark:'))
    assert.ok(jsHtml.includes('--shiki-light-bg:'))
    assert.ok(jsHtml.includes('--shiki-dark-bg:'))
    assert.ok(jsHtml.includes('<figcaption><span>demo.js</span></figcaption>'))
    assert.ok(jsHtml.includes('<td class="gutter"><pre><span class="line">10</span><br><span class="line">11</span><br></pre></td>'))
    assert.ok(jsHtml.includes('<span class="line marked">'))
    assert.ok(jsHtml.includes('&lt;tag&gt;&amp;'))

    // 关闭行号时不输出 .gutter，仍保留 figure.highlight.shiki 结构。
    const noGutter = highlightShiki('const y = 2;', { lang: 'js', line_number: false }, mockHexo)
    assert.ok(noGutter.includes('figure class="highlight shiki js"'))
    assert.ok(!noGutter.includes('class="gutter"'))

    // wrap: false 且无行号时输出 <pre class="shiki"><code>...</code></pre>。
    const unwrapped = highlightShiki('const z = 3;', { lang: 'js', line_number: false, wrap: false }, mockHexo)
    assert.ok(unwrapped.startsWith('<pre class="shiki" style="'))
    assert.ok(unwrapped.includes('<code class="language-js">'))

    // exclude_languages 与 mermaid.code_write 均原样输出原始 <pre><code>。
    assert.equal(highlightShiki('a < b', { lang: 'rawlang' }, mockHexo), '<pre><code class="language-rawlang">a &lt; b</code></pre>')
    assert.equal(highlightShiki('graph TD\nA-->B', { lang: 'mermaid' }, mockHexo), '<pre><code class="language-mermaid">graph TD\nA--&gt;B</code></pre>')

    // 未知语言安全回退为纯文本渲染而不抛错。
    const fallbackHtml = highlightShiki('hello world', { lang: 'unknown-xyz-lang' }, mockHexo)
    assert.ok(fallbackHtml.includes('data-lang="unknown-xyz-lang"'))
    assert.ok(fallbackHtml.includes('hello world'))

    // 过滤器在 syntax_highlighter 为 highlight.js 时跳过 Shiki 预热，为 shiki 时正常注册高亮器。
    let preFilter
    let shikiExec
    load('scripts/filters/shiki.js', {
      config: { syntax_highlighter: 'highlight.js' },
      theme: mockHexo.theme,
      on: () => {},
      extend: {
        filter: { register: (_, fn) => { preFilter = fn } },
        highlight: { register: (name, fn) => { if (name === 'shiki') shikiExec = fn } }
      }
    })
    assert.equal(typeof shikiExec, 'function')
    const skipped = await preFilter({ content: '```python\nprint(1)\n```' })
    assert.equal(skipped.content, '```python\nprint(1)\n```')
  } finally {
    disposeShiki()
  }
})

test('默认配置与 _config.yml 键结构完全一致且全量采用小写 snake_case', () => {
  const yaml = require('js-yaml')
  const defaults = require('../scripts/common/default_config')
  const parsed = yaml.load(fs.readFileSync(path.resolve(__dirname, '../_config.yml'), 'utf8'))

  const collectPaths = (obj, prefix = '', acc = []) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return acc
    for (const [key, value] of Object.entries(obj)) {
      const full = prefix ? `${prefix}.${key}` : key
      acc.push(full)
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        collectPaths(value, full, acc)
      }
    }
    return acc
  }

  const defaultPaths = collectPaths(defaults)
  const yamlPaths = collectPaths(parsed)
  assert.deepEqual(yamlPaths, defaultPaths)

  const badKeys = defaultPaths.filter(p => p.split('.').some(seg => !/^[a-z0-9_]+$/.test(seg)))
  assert.deepEqual(badKeys, [])
})
