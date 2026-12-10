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
    theme: { config: { echarts: { enable: true, option: { animation: false } } } },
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
      '<div class="abc-music-sheet">X:1 K:C</div>' +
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
  const docs = collectSearchDocs({ posts: [original, locked, hidden], pages: [] }, 'post', { config: { root: '/blog/' }, theme: { config: {} } })
  assert.equal(docs.length, 2)
  assert.equal(docs[0].url, '/blog/visible/')
  const cleaned = extractCleanText(docs[0].html)
  assert.equal(cleaned.headings, 'Heading One')
  assert.ok(cleaned.content.includes('Tab1 Tab2'))
  assert.ok(cleaned.content.includes('Second tab'))
  assert.ok(cleaned.content.includes('Hidden answer'))
  assert.ok(!cleaned.content.includes('查看答案'))
  assert.ok(!cleaned.content.includes('img.test'))
  assert.ok(!cleaned.content.includes('X:1'))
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
  const theme = { structured_data: { enable: true, alternate_name: ['One'] }, avatar: { img: '' }, post_copyright: {} }
  const locals = {
    theme, config: { url: 'https://example.test/', title: 'Site', author: 'Author', subtitle: 'Sub' },
    page: { layout: 'post', title: '</script><img>', permalink: 'https://example.test/post/', date: new Date('2026-01-01') },
    full_url_for: value => value, url_for: value => value, is_home: () => false
  }
  const html = pug.renderFile(file, locals)
  const body = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]
  assert.equal(JSON.parse(body).headline, locals.page.title)
  assert.ok(!body.includes('</script>'))
  assert.equal(pug.renderFile(file, { ...locals, theme: { ...theme, structured_data: { enable: false } } }), '')
  assert.equal(pug.renderFile(file, { ...locals, page: { layout: 'page' } }), '')
  const home = { ...locals, page: {}, is_home: () => true }
  assert.equal(pug.renderFile(file, home), pug.renderFile(file, home))
  assert.deepEqual(theme.structured_data.alternate_name, ['One'])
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
    theme.waline.serverURL = "https://comments.invalid"
    theme.artalk.server = "https://comments.invalid"
    theme.twikoo.envId = "https://comments.invalid"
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
    theme.comments.count = true
    theme[name.toLowerCase()][name === 'Waline' ? 'pageview' : 'visitor'] = true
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
  theme.waline.option = { pageview: true }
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
          '<div class="gallery-items">[{"url":"https://gallery.noise/1.jpg"}]</div>' +
          '<div class="abc-music-sheet">X:1 K:C</div>',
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
  assert.ok(!fragments.includes('X:1'))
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
  theme.darkmode = { enable: true, button: true, autoChangeMode: 2, start: 0, end: 18 }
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
  theme.artalk = { server: 'https://atk.test', site: 'Blog', option: { gravatar: { mirror: 'https://cravatar.cn/avatar/', params: 'mp' } } }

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
})

test('inject_head_js 在 meta[name="theme-color"] 被替换后仍能通过 syncThemeColor 与 setTheme 同步', () => {
  let helper
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.darkmode = { enable: true, button: true, autoChangeMode: 0 }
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

test('index.styl 无条件引入 _tags/*，post.styl 剧透样式覆盖独立页面', () => {
  const indexStyl = fs.readFileSync(path.resolve(__dirname, '../source/css/index.styl'), 'utf8')
  assert.ok(indexStyl.includes("@import '_tags/*'"))
  assert.ok(!indexStyl.includes("hexo-config('tag_plugins"))

  const postStyl = fs.readFileSync(path.resolve(__dirname, '../source/css/_layout/post.styl'), 'utf8')
  assert.ok(/^#article-container span\.spoiler$/m.test(postStyl))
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
  theme.artalk = { server: 'https://artalk.test/', site: 'blog', option: null }
  theme.lazyload = { enable: true, native: false, field: 'site', placeholder: null }
  theme.avatar.img = '/img/avatar.png'

  // shuoshuo.pug 在 placeholder 为 null 时不输出 "/null"，且传递 i18n 评论标签。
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
  assert.equal(ssCfg.lazyload.placeholder, '')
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
  assert.ok(flinkHtml.includes(`src="${theme.error_img.flink}"`))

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
    orderby: 'length',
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
    theme: { config: { series: { enable: true, orderBy: 'title', order: 1, number: false }, aside: { card_post_series: { enable: false } } } },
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

test('aside_categories、findArchivesTitle、aside_archives、navigation、prismjs 与边界模板回归', () => {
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
  const moment = require('moment-timezone')
  const archiveHtml = helpers.aside_archives.call({
    config: { archive_dir: 'archives', timezone: 'Asia/Shanghai', language: ['zh-CN', 'en'] },
    page: {},
    site: { posts: [{ date: moment('2026-01-15') }] },
    url_for: v => '/' + v,
    _p: k => k
  }, { type: 'monthly', format: 'YYYY-MM' })
  assert.ok(archiveHtml.includes('2026-01'))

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

  // prismjs.pug 优先遵循 syntax_highlighter 且禁用 async Worker。
  const prismSkip = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/prismjs.pug'), {
    theme: { asset: { prismjs_js: '/p.js', prismjs_autoloader: '/a.js', prismjs_lineNumber_js: '/l.js' } },
    config: { syntax_highlighter: 'highlight.js', prismjs: { enable: true, preprocess: false } },
    url_for: v => v
  })
  assert.equal(prismSkip.trim(), '')
  const prismRun = pug.renderFile(path.resolve(__dirname, '../layout/includes/third-party/prismjs.pug'), {
    theme: { asset: { prismjs_js: '/p.js', prismjs_autoloader: '/a.js', prismjs_lineNumber_js: '/l.js' } },
    config: { syntax_highlighter: 'prismjs', prismjs: { enable: true, preprocess: false } },
    url_for: v => v
  })
  assert.ok(prismRun.includes('highlightAllUnder?.($article, false)'))

  // 404.pug 无图时不渲染 /null；config_site.pug 对说说页禁用 isToc；rightside.pug 裁剪空格并在无隐藏项时隐藏齿轮。
  const err404 = pug.renderFile(path.resolve(__dirname, '../layout/includes/page/404.pug'), {
    theme: { error_404: { background: null, subtitle: 'Not Found' }, default_top_img: null },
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
      readmode: true,
      darkmode: { enable: false, button: false },
      aside: { enable: false, button: false },
      rightside_item_order: { enable: true, hide: ' readmode ', show: ' toc ' },
      rightside_config_animation: false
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
    theme: { config: { error_img: { flink: '/404.gif' } } },
    render: { renderSync: () => null },
    extend: { tag: { register: (_, fn) => { flinkTag = fn } } }
  })
  assert.equal(flinkTag([], ''), '<div class="flink"></div>')

  // inject_head_js 在 localStorage 抛出 SecurityError 时不中断后续初始化。
  let headJsHelper
  const headTheme = structuredClone(require('../scripts/common/default_config'))
  headTheme.darkmode = { enable: true, button: true, autoChangeMode: 0 }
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
