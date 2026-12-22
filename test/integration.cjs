// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
// 使用独立测试站点，生成文件写入临时目录。
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const theme = path.resolve(__dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dragonfly-test-'))
const base = require('./site/config.cjs')
const sitePackage = require('./site/package.json')
const components = {
  layout: { max_width: '1320px' },
  appearance: { preloader: true },
  article_style: { link: { enable: true, external_icon: true } },
  navigation: { enable: true, cache: true, preload: true, exclude: ['/policy/'] },
  visitor_counter: { site_uv: true, site_pv: true, page_pv: true, element_id: { site_uv: 'custom-uv', site_pv: 'custom-site-pv', page_pv: 'custom-page-pv' }, element_class: { site_uv: 'custom-count', site_pv: 'custom-count', page_pv: 'custom-count' } },
  darkmode: { enable: true, button: true },
  seo: { structured_data: { enable: true }, nofollow: { enable: true, field: 'site' } },
  search: { use: 'minisearch' },
  media: { lightbox: { use: 'photoswipe', options: { bgOpacity: 0.72 } } },
  charts: {
    echarts: { enable: true, height: 320, init_options: { renderer: 'svg' } },
    chartjs: { enable: true, options: { animation: false } },
    mermaid: { enable: true, options: { fontFamily: 'monospace' } }
  },
  math: { use: 'katex', per_page: true, mathjax: { mhchem: true, tex: { macros: { AuditSymbol: '\\mathbf{X}' } } }, katex: { copy_tex: true, mhchem: true, options: { macros: { '\\AuditSymbol': '\\mathbf{X}' } } } }
}
const run = (args, site, env = {}) => {
  const result = spawnSync(process.execPath, args, { cwd: site, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 180000 })
  process.stdout.write(result.stdout || '')
  process.stderr.write(result.stderr || '')
  if (result.status !== 0 || /^ERROR\b/m.test((result.stdout || '') + (result.stderr || ''))) throw result.error || new Error(`Test failed in ${site}: ${result.status}`)
}
try {
  for (const variant of ['default', 'components', 'shiki', 'subpath', 'navigation-off', 'cdn-modules', 'development', 'fuse', 'pagefind', 'npmmirror', 'zstatic', 'i18n']) {
    if (process.env.TEST_VARIANT && process.env.TEST_VARIANT !== variant) continue
    const site = path.join(temp, variant)
    fs.mkdirSync(path.join(site, 'source/_posts'), { recursive: true })
    fs.mkdirSync(path.join(site, 'themes'), { recursive: true })
    fs.symlinkSync(theme, path.join(site, 'themes/dragonfly'), 'dir')
    fs.symlinkSync(path.join(theme, 'node_modules'), path.join(site, 'node_modules'), 'dir')
    fs.writeFileSync(path.join(site, 'package.json'), JSON.stringify(sitePackage))
    const config = structuredClone(base)
    const basic = ['default', 'development', 'fuse', 'pagefind', 'shiki', 'i18n'].includes(variant)
    if (!basic) Object.assign(config.theme_config, structuredClone(components))
    if (variant === 'subpath') {
      config.root = '/blog/'
      config.url += '/blog'
      config.theme_config.cdn = { internal_provider: 'local', third_party_provider: 'custom', custom_format: 'https://registry.npmmirror.com/${name}/${version}/files/${file}' }
    }
    if (variant === 'navigation-off') {
      config.theme_config.navigation.enable = false
      config.theme_config.cdn = { internal_provider: 'local', third_party_provider: 'local' }
    }
    if (variant === 'cdn-modules' || variant === 'development') {
      config.theme_config.cdn.internal_provider = 'custom'
      config.theme_config.cdn.internal_custom_format = 'https://dragonfly-assets.test/${file}'
      config.theme_config.cdn.development = variant === 'development'
    }
    if (variant === 'shiki') {
      config.syntax_highlighter = 'shiki'
      config.theme_config.darkmode = { enable: true, button: true }
      config.theme_config.navigation = { enable: true, cache: true, preload: true }
      config.theme_config.search = { use: 'minisearch' }
      config.theme_config.code_blocks = {
        mac_style: true,
        height_limit: 160,
        copy: true,
        language: true,
        shrink: false,
        fullpage: true,
        shiki: {
          themes: { light: 'material-theme-lighter', dark: 'material-theme-darker' },
          line_number: true
        }
      }
    }
    if (variant === 'fuse') {
      config.theme_config.search = { use: 'fuse' }
      config.theme_config.navigation = { enable: true }
    }
    if (variant === 'pagefind') {
      config.theme_config.search = { use: 'pagefind' }
      config.theme_config.navigation = { enable: true }
    }
    if (['npmmirror', 'zstatic'].includes(variant)) {
      config.root = '/blog/'
      config.url += '/blog'
      config.theme_config.cdn = { internal_provider: 'local', third_party_provider: variant }
    }
    if (variant === 'i18n') {
      config.language = 'zh-CN'
      config.permalink = 'article/:title/'
      config.theme_config.navigation = { enable: true, cache: true, preload: false }
      config.theme_config.search = { use: 'minisearch' }
      config.theme_config.menu = {
        首页: '/ || fas fa-home',
        归档: '/archives/ || fas fa-archive',
        标签: '/tags/ || fas fa-tags',
        分类: '/categories/ || fas fa-folder-open'
      }
      config.theme_config.i18n = {
        enable: true,
        default_lang: 'zh-CN',
        prefix_default_locale: false,
        missing_translation: 'home',
        switcher: true,
        locales: {
          'zh-CN': {
            label: '简体中文',
            title: '中文站点',
            subtitle: '中文副标题',
            aside: { card_announcement: { content: '中文公告内容' } }
          },
          en: {
            label: 'English',
            prefix: 'en',
            title: 'English Site',
            subtitle: 'English Subtitle',
            menu: {
              Home: '/ || fas fa-home',
              Archives: '/archives/ || fas fa-archive',
              Tags: '/tags/ || fas fa-tags',
              Categories: '/categories/ || fas fa-folder-open'
            },
            aside: { card_announcement: { content: 'English Notice Content' } },
            ui: { aside: { articles: 'Entries' } }
          },
          ja: {
            label: '日本語',
            prefix: 'ja',
            fallback_posts: true
          }
        }
      }
    }
    if (process.env.TEST_PROVIDER) config.theme_config.cdn.third_party_provider = process.env.TEST_PROVIDER
    if (variant === 'i18n') {
      fs.writeFileSync(path.join(site, '_config.yml'), JSON.stringify(config))
      for (const [slug, type] of [['tags', 'tags'], ['categories', 'categories']]) {
        fs.mkdirSync(path.join(site, 'source', slug), { recursive: true })
        fs.writeFileSync(path.join(site, 'source', slug, 'index.md'), `---\ntitle: ${slug}\ntype: ${type}\n---\n`)
      }
      fs.mkdirSync(path.join(site, 'source/_posts/en'), { recursive: true })
      fs.writeFileSync(path.join(site, 'source/_posts/shared.md'), `---\ntitle: 你好世界中文\nslug: shared01\ndate: 2026-01-10\ncategories:\n  - Tech\ntags:\n  - Hexo\n---\nSharedPostToken 中文测试内容。\n`)
      fs.writeFileSync(path.join(site, 'source/_posts/only-zh.md'), `---\ntitle: 仅中文文章\nslug: onlyzh01\ndate: 2026-01-05\ncategories:\n  - Tech\ntags:\n  - Hexo\n---\nOnlyChineseSecretToken 中文独有内容。\n`)
      fs.writeFileSync(path.join(site, 'source/_posts/en/shared.md'), `---\ntitle: Hello World English\nslug: shared01\ndate: 2026-01-10\ncategories:\n  - Tech\ntags:\n  - Hexo\n---\nSharedPostToken English test body.\n`)
      fs.writeFileSync(path.join(site, 'source/_posts/second.en.md'), `---\ntitle: Second English Post\nslug: seconden01\ndate: 2026-01-08\ncategories:\n  - Tech\ntags:\n  - Hexo\n---\nEnglish companion post for pagination and related recommendations.\n`)
      console.log('Testing:', variant)
      run([require.resolve('hexo/bin/hexo'), 'generate'], site)
      run([path.join(__dirname, 'i18n-browser.cjs'), path.join(site, 'public')], site)
      continue
    }
    fs.writeFileSync(path.join(site, '_config.yml'), JSON.stringify(config))
    for (const slug of ['tags', 'about', 'policy']) {
      fs.mkdirSync(path.join(site, 'source', slug), { recursive: true })
      fs.writeFileSync(path.join(site, 'source', slug, 'index.md'), `---\ntitle: ${slug}\n---\nTest ${slug} page.`)
    }
    fs.mkdirSync(path.join(site, 'source/script-contract'), { recursive: true })
    fs.writeFileSync(path.join(site, 'source/script-contract/index.md'), `---
title: Script contract
comments: false
---
<div id="script-contract">Script fixture</div>
<script>window.__unmarkedRuns = (window.__unmarkedRuns || 0) + 1</script>
<script data-swup-reload-script>window.__markedRuns = (window.__markedRuns || 0) + 1; window.__scriptOrder = []</script>
<script data-swup-reload-script src="${config.root}contract-classic.js"></script>
<script data-swup-reload-script>window.__scriptOrder.push('inline')</script>
<script data-swup-reload-script async src="${config.root}contract-async.js"></script>
<script data-swup-reload-script type="module" src="${config.root}contract-module.js"></script>
<script type="application/json" id="contract-data">{"value":1}</script>
`)
    fs.writeFileSync(path.join(site, 'source/contract-classic.js'), "window.__classicRuns = (window.__classicRuns || 0) + 1; window.__scriptOrder.push('classic')")
    fs.writeFileSync(path.join(site, 'source/contract-async.js'), 'window.__asyncRuns = (window.__asyncRuns || 0) + 1')
    fs.writeFileSync(path.join(site, 'source/contract-module.js'), `window.__moduleRuns = (window.__moduleRuns || 0) + 1
const mount = () => { if (document.getElementById('script-contract')) window.__moduleMounts = (window.__moduleMounts || 0) + 1 }
dragonfly.addGlobalFn('pageLoad', mount, 'contractModule')
if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded', mount, { once: true })
`)
    fs.mkdirSync(path.join(site, 'source/gallery'), { recursive: true })
    fs.writeFileSync(path.join(site, 'source/gallery/index.md'), `---
title: Gallery
comments: false
---
{% gallery true,1,1 %}
![First](${config.root}img/favicon.ico)
![Second](${config.root}img/favicon.ico)
{% endgallery %}
{% gallery url,/gallery-data.json,true %}{% endgallery %}
`)
    fs.writeFileSync(path.join(site, 'source/gallery-data.json'), JSON.stringify([{ url: config.root + 'img/favicon.ico', alt: 'Remote gallery' }]))
    for (const [slug, type, setting, dataFile] of [['notes', 'shuoshuo', 'shuoshuo_url', 'notes-data.json'], ['links', 'link', 'flink_url', 'links-data.json']]) {
      fs.mkdirSync(path.join(site, 'source', slug), { recursive: true })
      fs.writeFileSync(path.join(site, 'source', slug, 'index.md'), `---\ntitle: ${slug}\ntype: ${type}\ncomments: false\n${setting}: /${dataFile}\n---\n`)
    }
    fs.writeFileSync(path.join(site, 'source/notes-data.json'), JSON.stringify(Array.from({ length: 10 }, (_, index) => ({ date: '2026-01-01T12:00:00Z', author: 'Test author', content: `<p>Note ${index}</p>`, tags: ['test'] }))))
    fs.writeFileSync(path.join(site, 'source/links-data.json'), JSON.stringify([{ class_name: 'Test links', class_desc: 'Fixture', link_list: [{ name: 'Example', link: 'https://example.test/', avatar: config.root + 'img/favicon.ico', descr: 'Test link' }] }]))
    fs.mkdirSync(path.join(site, 'source/img'), { recursive: true })
    for (const scale of [1, 2]) fs.writeFileSync(path.join(site, 'source/img', `fixture${scale === 2 ? '-2x' : ''}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${80 * scale}" height="${40 * scale}"><rect width="100%" height="100%" fill="#368a67"/></svg>`)
    for (const encrypted of [false, true]) fs.writeFileSync(path.join(site, 'source/_posts', `image-test-${encrypted ? 'private' : 'public'}.md`), `---
title: Image test ${encrypted ? 'private' : 'public'}
date: 2024-01-01
slug: image-test-${encrypted ? 'private' : 'public'}
comments: false
${encrypted ? 'password: component-test-only\ncache_ttl: 0\n' : ''}---
<img id="critical-image" src="/img/fixture.svg" width="80" height="40" fetchpriority="high" alt="Critical image">
<picture><source srcset="/img/fixture.svg 1x, /img/fixture-2x.svg 2x"><img id="responsive-image" src="/img/fixture.svg" srcset="/img/fixture.svg 1x, /img/fixture-2x.svg 2x" sizes="80px" width="80" height="40" alt="Responsive image"></picture>
<img id="ordinary-image" src="/img/fixture.svg" width="80" height="40" alt="Ordinary image">

\`\`\`rust
fn greet(name: &str) -> String {
    format!("Hello, {}!", name)
}
\`\`\`
`)
    // 通过固定夹具保持页面高度，验证滚动位置恢复；post-0 附带分类、标签、黑幕、外链与多语言代码块夹具。
    for (let i = 0; i < 8; i++) {
      const postBody = i === 0
        ? `---\ntitle: Post 0\ndate: 2025-01-01\ncategories:\n  - Tech\n  - Notes\ntags:\n  - AlphaTag\n  - BetaTag\n---\nTest post 0 with [External Doc](https://example.test/doc) and !!secret text with [hidden link](https://example.test/spoiler)!!.\n\n\`\`\`js mark:2\nfunction greet(name) {\n  const msg = \`Hello, \${name}!\`\n  return msg\n}\n\`\`\`\n\n\`\`\`\nplain text line 1\nplain text line 2\n\`\`\`\n\n## Search Anchor Section\n\nDeep section details for anchor testing.\n`
        : `---\ntitle: Post ${i}\ndate: 2025-01-01\n---\nTest post ${i}.`
      fs.writeFileSync(path.join(site, 'source/_posts', `post-${i}.md`), postBody)
    }
    const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/components.md'), 'utf8')
    for (const engine of basic ? [] : ['katex', 'mathjax']) for (const encrypted of [false, true]) {
      const slug = `${engine === 'katex' ? 'component-test' : 'ssr-mathjax'}-${encrypted ? 'private' : 'public'}`
      let content = fixture.replace(/^abbrlink:.*$/m, `slug: ${slug}\nmath: ${engine}`)
        .replace(/^title:.*$/m, `title: ${engine === 'mathjax' ? 'Server MathJax ' + (encrypted ? 'private' : 'public') : encrypted ? 'Component integration test' : 'Public Component integration test <T>'}`)
      if (!encrypted) content = content.replace(/^password:.*\n/m, '')
      if (engine === 'mathjax') content += fs.readFileSync(path.join(__dirname, 'fixtures/math-layout.md'), 'utf8')
      fs.writeFileSync(path.join(site, 'source/_posts', slug + '.md'), content)
    }
    console.log('Testing:', variant)
    run([require.resolve('hexo/bin/hexo'), 'generate'], site)
    run([path.join(__dirname, basic || variant === 'navigation-off' ? 'smoke.cjs' : 'browser.cjs'), path.join(site, 'public')], site, {
      TEST_ROOT: config.root, TEST_VARIANT: variant, MOCK_VISITOR_COUNTER: '1', TEST_MATHJAX: '1'
    })
  }
} finally {
  if (process.env.TEST_KEEP_OUTPUT) console.log('Test output:', temp)
  else fs.rmSync(temp, { recursive: true, force: true })
}
