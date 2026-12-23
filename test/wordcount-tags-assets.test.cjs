// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

const {
  analyzeHtmlWords,
  getPageWordStats,
  formatWordCount,
  estimateReadingMinutes
} = require('../scripts/common/wordcount')
const {
  resolveActiveBrowserEntries,
  selectBrowserManifestFiles
} = require('../scripts/generators/browser-assets')
const { resolveCoAuthors } = require('../scripts/common/co_authors')
const pug = require('pug')

function loadHelpers () {
  const helpers = {}
  const file = path.resolve(__dirname, '../scripts/helpers/page.js')
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    hexo: {
      config: { archive_dir: 'archives' },
      theme: { config: {} },
      extend: { helper: { register: (name, fn) => { helpers[name] = fn } } }
    },
    require: createRequire(file)
  })
  return helpers
}

test('analyzeHtmlWords 准确统计中英日韩混排字数、剔除纯标点并跳过非正文噪音', () => {
  // 全角标点不应计为英文单词
  const zhPunct = analyzeHtmlWords('<p>你好，世界！这是一个测试。（包含全角标点、顿号、引号“测试”）</p>')
  assert.deepEqual(zhPunct, { cjk: 22, words: 0, total: 22 })

  // 中英混排保留常见技术词与撇号连词
  const mixed = analyzeHtmlWords('<p>在 <strong>Linux</strong> 下使用 C++20、Node.js 26.15，It&#39;s well-known！</p>')
  assert.equal(mixed.cjk, 4) // 在 下 使 用
  assert.equal(mixed.words, 6) // Linux, C++20, Node.js, 26.15, It's, well-known

  // 跳过代码行号、KaTeX、Mermaid、图表 JSON、嵌套提示块、标题锚点
  const noisy = [
    '<div class="post-notice"><div class="post-notice-head"><span>提示标题</span></div><p>提示正文</p></div>',
    '<h2 id="s1">章节标题<a class="header-anchor" href="#s1">#</a></h2>',
    '<p>正文开始</p><p>Hello world</p>',
    '<figure class="highlight"><table><tr><td class="gutter"><pre><span class="line">1</span><span class="line">2</span></pre></td><td class="code"><pre><span>const a = 1</span></pre></td></tr></table></figure>',
    '<span class="katex"><span class="katex-mathml"><math>frac x y</math></span><span class="katex-html">x/y</span></span>',
    '<div class="mermaid-wrap"><svg><text>NodeA NodeB</text></svg></div>',
    '<textarea class="echarts-data">{"series":[{"name":"noise"}]}</textarea>'
  ].join('')
  const cleaned = analyzeHtmlWords(noisy)
  assert.equal(cleaned.cjk, 8) // 章节标题 + 正文开始
  assert.equal(cleaned.words, 5) // Hello, world, const, a, 1

  // 加密文章优先读取未加密原文，缓存自动感知内容变更
  const page = { encrypt: true, _encrypt_origin: '<p>秘密内容</p>', content: '<div class="df-encrypt-box">locked</div>' }
  const first = getPageWordStats(page)
  assert.equal(first.total, 4)
  assert.equal(getPageWordStats(page), first)
  page._encrypt_origin = '<p>秘密内容更新</p>'
  assert.equal(getPageWordStats(page).total, 6)

  assert.equal(formatWordCount(99999), 99999)
  assert.equal(formatWordCount(105000), '105k')
  assert.equal(estimateReadingMinutes({ cjk: 600, words: 400 }), 4)
  assert.equal(estimateReadingMinutes({ cjk: 10, words: 0 }), 1)
})

test('cloudTags 支持 pill / cloud / classic 三种样式且 random 与配色完全确定无伪变更', () => {
  const helpers = loadHelpers()
  const tags = [
    { name: 'Linux', path: 'tags/Linux/', length: 10 },
    { name: 'Rust', path: 'tags/Rust/', length: 4 },
    { name: '随感', path: 'tags/随感/', length: 1 },
    { name: 'Hexo', path: 'tags/Hexo/', length: 7 }
  ]
  const ctx = { url_for: v => '/' + v }

  // pill 样式：胶囊徽章 + 计数角标，无随机颜色
  const pillHtml = helpers.cloudTags.call(ctx, { source: tags, style: 'pill', order_by: 'length', order: -1, show_count: true })
  assert.ok(pillHtml.includes('class="tag-pill"'))
  assert.ok(pillHtml.includes('class="tag-pill-count">10<'))
  assert.ok(pillHtml.indexOf('Linux') < pillHtml.indexOf('Hexo'))
  const pillNoCount = helpers.cloudTags.call(ctx, { source: tags, style: 'pill', show_count: false })
  assert.ok(!pillNoCount.includes('tag-pill-count'))

  // cloud 样式：排版文字云 + 字号与权重变量
  const cloudHtml = helpers.cloudTags.call(ctx, { source: tags, style: 'cloud', order_by: 'length', order: -1, minfontsize: 1.05, maxfontsize: 1.65, unit: 'em' })
  assert.ok(cloudHtml.includes('class="tag-word"'))
  assert.ok(cloudHtml.includes('--tag-weight:'))
  assert.ok(cloudHtml.includes('class="tag-word-count"'))

  // classic + random 连续调用多次输出逐字节完全一致（零伪变更）
  const run1 = helpers.cloudTags.call(ctx, { source: tags, style: 'classic', order_by: 'random', minfontsize: 1.15, maxfontsize: 1.45, unit: 'em' })
  const run2 = helpers.cloudTags.call(ctx, { source: tags, style: 'classic', order_by: 'random', minfontsize: 1.15, maxfontsize: 1.45, unit: 'em' })
  assert.equal(run1, run2)
  assert.ok(!run1.includes('rgb('))
})

test('selectBrowserManifestFiles 按站点配置与页面内容仅输出可达运行时与依赖 chunk', () => {
  const manifest = {
    entries: {
      main: 'js/build/production/main-AAA.js',
      utils: 'js/build/production/utils-AAA.js',
      navigation: 'js/build/production/navigation-AAA.js',
      minisearch: 'js/build/production/minisearch-AAA.js',
      fuse: 'js/build/production/fuse-AAA.js',
      pagefind: 'js/build/production/pagefind-AAA.js',
      echarts_runtime: 'js/build/production/echarts_runtime-AAA.js',
      chartjs_runtime: 'js/build/production/chartjs_runtime-AAA.js',
      encrypt_runtime: 'js/build/production/encrypt_runtime-AAA.js',
      shuoshuo_runtime: 'js/build/production/shuoshuo_runtime-AAA.js'
    },
    imports: {
      'js/build/production/main-AAA.js': [{ path: 'js/build/production/chunks/article-AAA.js', kind: 'dynamic-import' }],
      'js/build/production/chunks/article-AAA.js': [{ path: 'js/build/production/chunks/shared-AAA.js', kind: 'import-statement' }],
      'js/build/production/minisearch-AAA.js': [{ path: 'js/build/production/chunks/search-common-AAA.js', kind: 'import-statement' }],
      'js/build/production/fuse-AAA.js': [{ path: 'js/build/production/chunks/fuse-only-AAA.js', kind: 'import-statement' }],
      'js/build/production/utils-AAA.js': []
    },
    files: [
      { path: 'js/build/production/main-AAA.js' },
      { path: 'js/build/production/main-AAA.js.map' },
      { path: 'js/build/production/utils-AAA.js' },
      { path: 'js/build/production/utils-AAA.js.map' },
      { path: 'js/build/production/navigation-AAA.js' },
      { path: 'js/build/production/navigation-AAA.js.map' },
      { path: 'js/build/production/minisearch-AAA.js' },
      { path: 'js/build/production/minisearch-AAA.js.map' },
      { path: 'js/build/production/fuse-AAA.js' },
      { path: 'js/build/production/fuse-AAA.js.map' },
      { path: 'js/build/production/pagefind-AAA.js' },
      { path: 'js/build/production/echarts_runtime-AAA.js' },
      { path: 'js/build/production/chartjs_runtime-AAA.js' },
      { path: 'js/build/production/encrypt_runtime-AAA.js' },
      { path: 'js/build/production/shuoshuo_runtime-AAA.js' },
      { path: 'js/build/production/chunks/article-AAA.js' },
      { path: 'js/build/production/chunks/article-AAA.js.map' },
      { path: 'js/build/production/chunks/shared-AAA.js' },
      { path: 'js/build/production/chunks/fuse-only-AAA.js' },
      { path: 'js/build/production/chunks/search-common-AAA.js' },
      { path: 'licenses/dragonfly/NOTICE' }
    ]
  }

  const themeCfg = {
    navigation: { enable: true },
    search: { use: 'minisearch' },
    charts: { echarts: { enable: false }, mermaid: { enable: false }, chartjs: { enable: false } },
    home: { subtitle: { enable: false } },
    aside: { card_newest_comments: { enable: false } },
    encrypt: { enable: true }
  }
  const localsNoEncryptNoShuoshuo = {
    posts: [{ content: '<p>plain</p>' }],
    pages: [{ type: 'tags' }],
    hidden_posts: []
  }

  const active = resolveActiveBrowserEntries(themeCfg, localsNoEncryptNoShuoshuo)
  assert.deepEqual([...active].sort(), ['main', 'minisearch', 'navigation', 'utils'])

  const emitted = new Set(selectBrowserManifestFiles(manifest, themeCfg, localsNoEncryptNoShuoshuo).map(f => f.path))
  assert.ok(emitted.has('js/build/production/main-AAA.js'))
  assert.ok(emitted.has('js/build/production/chunks/article-AAA.js'))
  assert.ok(emitted.has('js/build/production/chunks/shared-AAA.js'))
  assert.ok(emitted.has('js/build/production/minisearch-AAA.js'))
  assert.ok(emitted.has('js/build/production/chunks/search-common-AAA.js'))
  assert.ok(emitted.has('licenses/dragonfly/NOTICE'))
  // 未启用的搜索与组件及其专属 chunk 全部剔除
  assert.ok(!emitted.has('js/build/production/fuse-AAA.js'))
  assert.ok(!emitted.has('js/build/production/chunks/fuse-only-AAA.js'))
  assert.ok(!emitted.has('js/build/production/pagefind-AAA.js'))
  assert.ok(!emitted.has('js/build/production/echarts_runtime-AAA.js'))
  assert.ok(!emitted.has('js/build/production/encrypt_runtime-AAA.js'))
  assert.ok(!emitted.has('js/build/production/shuoshuo_runtime-AAA.js'))

  // 站点含加密文章与说说页时自动包含对应运行时
  const localsWithBoth = {
    posts: [{ encrypt: true }],
    pages: [{ type: 'shuoshuo' }],
    hidden_posts: []
  }
  const activeBoth = resolveActiveBrowserEntries(themeCfg, localsWithBoth)
  assert.ok(activeBoth.has('encrypt_runtime'))
  assert.ok(activeBoth.has('shuoshuo_runtime'))
})

test('resolveCoAuthors 与版权/结构化数据模板支持人类与 AI 标识、邮箱与链接并拒绝危险协议', () => {
  const parsed = resolveCoAuthors({
    co_authors: [
      'Alice',
      { name: 'Bob', type: 'human', email: 'mailto:bob@example.test', url: 'https://bob.example.test' },
      { name: 'Gemini', type: 'AI', url: 'https://deepmind.google/models/model-cards/gemini-4-neon/' },
      { name: 'Eve', url: 'javascript:alert(1)', email: 'invalid-email' },
      { name: '   ' }
    ]
  })
  assert.equal(parsed.length, 4)
  assert.deepEqual(parsed[0], { name: 'Alice', type: 'human', email: null, url: null, external: false })
  assert.deepEqual(parsed[1], { name: 'Bob', type: 'human', email: 'bob@example.test', url: 'https://bob.example.test', external: true })
  assert.deepEqual(parsed[2], { name: 'Gemini', type: 'ai', email: null, url: 'https://deepmind.google/models/model-cards/gemini-4-neon/', external: true })
  assert.deepEqual(parsed[3], { name: 'Eve', type: 'human', email: null, url: null, external: false })

  // 兼容 coauthors 别名
  assert.equal(resolveCoAuthors({ coauthors: { name: 'GPT', ai: true } })[0].type, 'ai')

  // 版权区模板渲染共同作者、人类/AI 徽标与邮箱图标
  const defaults = require('../scripts/common/default_config')
  const theme = structuredClone(defaults)
  const labels = {
    'post.copyright.author': '文章作者',
    'post.copyright.co_authors': '共同作者',
    'post.copyright.author_type.human': '人类',
    'post.copyright.author_type.ai': 'AI',
    'post.copyright.link': '文章链接',
    'post.copyright.copyright_notice': '版权声明'
  }
  const copyrightHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/post/post-copyright.pug'), {
    theme,
    config: { author: 'Lynx', url: 'https://example.test', title: 'Blog' },
    page: {
      permalink: 'https://example.test/post/',
      co_authors: [
        { name: 'Bob', type: 'human', email: 'bob@example.test', url: 'https://bob.example.test' },
        { name: 'Carol', type: 'human', email: 'carol@example.test' },
        { name: 'Gemini', type: 'ai', url: 'https://deepmind.google/models/model-cards/gemini-4-neon/' }
      ]
    },
    resolve_co_authors: resolveCoAuthors,
    url_for: v => v,
    _p: k => labels[k] || k
  })
  assert.ok(copyrightHtml.includes('class="post-copyright__coauthors"'))
  assert.ok(copyrightHtml.includes('href="https://bob.example.test"'))
  assert.ok(copyrightHtml.includes('href="mailto:bob@example.test"'))
  assert.ok(copyrightHtml.includes('href="mailto:carol@example.test"'))
  assert.ok(copyrightHtml.includes('class="co-author-badge is-human">人类<'))
  assert.ok(copyrightHtml.includes('class="co-author-badge is-ai">AI<'))

  // 结构化数据输出共同作者
  theme.seo.structured_data.enable = true
  const ldHtml = pug.renderFile(path.resolve(__dirname, '../layout/includes/head/structured_data.pug'), {
    theme,
    config: { author: 'Lynx', url: 'https://example.test', title: 'Blog' },
    page: {
      layout: 'post',
      title: 'Demo',
      permalink: 'https://example.test/post/',
      date: new Date('2026-12-22T00:00:00Z'),
      co_authors: [
        { name: 'Bob', type: 'human', email: 'bob@example.test', url: 'https://bob.example.test' },
        { name: 'Gemini', type: 'ai', url: 'https://deepmind.google/models/model-cards/gemini-4-neon/' }
      ]
    },
    resolve_co_authors: resolveCoAuthors,
    full_url_for: v => v,
    url_for: v => v,
    is_home: () => false
  })
  const ld = JSON.parse(ldHtml.match(/<script[^>]*>([\s\S]*)<\/script>/)[1])
  assert.equal(ld.author.length, 3)
  assert.equal(ld.author[1]['@type'], 'Person')
  assert.equal(ld.author[1].email, 'mailto:bob@example.test')
  assert.equal(ld.author[2]['@type'], 'SoftwareApplication')
  assert.equal(ld.author[2].name, 'Gemini')
})
