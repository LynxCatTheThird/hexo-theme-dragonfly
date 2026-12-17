// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Readable } = require('node:stream')
const { createMinifier, matchesExclude } = require('../scripts/common/minify')
const { isMinifyActive, isPrebuiltThemeAsset, minifyRoutes } = require('../scripts/filters/minify')

test('matchesExclude 支持 basename、单星与双星路径匹配', () => {
  const patterns = ['*.min.css', '*.min.js', '**/pagefind/**', 'search.json']
  assert.equal(matchesExclude('js/vendor/app.min.js', patterns), true)
  assert.equal(matchesExclude('css/extra.min.css', patterns), true)
  assert.equal(matchesExclude('pagefind/pagefind.js', patterns), true)
  assert.equal(matchesExclude('blog/pagefind/chunk/a.js', patterns), true)
  assert.equal(matchesExclude('search.json', patterns), true)
  assert.equal(matchesExclude('js/custom.js', patterns), false)
  assert.equal(matchesExclude('css/custom.css', patterns), false)
})

test('minifyHtml 压缩内联脚本、样式、JSON-LD 与跨标签换行，完整保留代码空白、加密载荷与行内间距', () => {
  const { minifyHtml } = createMinifier()
  const input = `<!doctype html>
<html lang="zh-CN">
  <head>
    <!-- 普通注释应当删除 -->
    <!-- more -->
    <!--[if IE]><script>var ie = 1;</script><![endif]-->
    <style>
      .demo {
        color: #ffffff;
        margin: 0px 0px;
      }
    </style>
    <script>
      // 含 $& 特殊字符不应被 String.replace 误解析
      const greeting = "hello $& world";
      const sum = (a, b) => { return a + b; };
    </script>
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "name": "<tag> & demo"
      }
    </script>
    <script type="application/json" class="df-encrypt-payload">{"v":1,"ct":"AAA"}</script>
  </head>
  <body>
    <p><a href="/a">甲</a> <a href="/b">乙</a></p>
    <pre><code class="language-js">const a = 1;
    const b = 2;   <!-- 保留代码内注释 --></code></pre>
    <textarea>  第一行
  第二行  </textarea>
  </body>
</html>`

  const out = minifyHtml(input)
  assert.ok(!out.includes('普通注释应当删除'))
  assert.ok(out.includes('<!-- more -->'))
  assert.ok(out.includes('<!--[if IE]>'))
  assert.ok(out.includes('<style>.demo{color:#fff;margin:0}</style>'))
  assert.ok(out.includes('const greeting="hello $& world"'))
  assert.ok(out.includes('{"@context":"https://schema.org","name":"\\u003ctag\\u003e & demo"}'))
  assert.ok(out.includes('<script type="application/json" class="df-encrypt-payload">{"v":1,"ct":"AAA"}</script>'))
  assert.ok(out.includes('<a href="/a">甲</a> <a href="/b">乙</a>'), 'Inline space between links must be preserved')
  assert.ok(out.includes('const a = 1;\n    const b = 2;   <!-- 保留代码内注释 -->'), '<pre><code> whitespace and literals must stay intact')
  assert.ok(out.includes('<textarea>  第一行\n  第二行  </textarea>'), '<textarea> whitespace must stay intact')
  assert.ok(!out.includes('</head>\n  <body>'))
})

test('minifyJs、minifyCss 与 minifyJson 在语法错误时安全回退原文', () => {
  const { minifyJs, minifyCss, minifyJson } = createMinifier()
  assert.equal(minifyJs('const x = 1 + 2; // c'), 'const x=3;')
  assert.equal(minifyCss('body { color: #ffffff; }'), 'body{color:#fff}')
  assert.equal(minifyJson('{\n  "a": 1,\n  "b": [2, 3]\n}'), '{"a":1,"b":[2,3]}')

  const badJs = 'function ( {'
  assert.equal(minifyJs(badJs), badJs)
  const badJson = '{ /* comment */ a: 1 }'
  assert.equal(minifyJson(badJson), badJson)
})

test('isMinifyActive 尊重 enable 与 skip_server，minifyRoutes 跳过主题预构建产物与排除项', async () => {
  assert.equal(isMinifyActive({ theme: { config: { minify: { enable: false } } }, env: { cmd: 'generate' } }), false)
  assert.equal(isMinifyActive({ theme: { config: { minify: { enable: true, skip_server: true } } }, env: { cmd: 'server' } }), false)
  assert.equal(isMinifyActive({ theme: { config: { minify: { enable: true, skip_server: true } } }, env: { cmd: 's' } }), false)
  assert.equal(isMinifyActive({ theme: { config: { minify: { enable: true, skip_server: false } } }, env: { cmd: 'server' } }), true)
  assert.equal(isMinifyActive({ theme: { config: { minify: { enable: true, skip_server: true } } }, env: { cmd: 'generate' } }), true)

  assert.equal(isPrebuiltThemeAsset('css/index.css', { cdn: { development: false } }), true)
  assert.equal(isPrebuiltThemeAsset('css/index.css', { cdn: { development: true } }), false)
  assert.equal(isPrebuiltThemeAsset('js/build/production/main-ABC.js', {}), true)
  assert.equal(isPrebuiltThemeAsset('js/custom.js', {}), false)

  const store = new Map([
    ['css/index.css', 'body { color: #ffffff; }'],
    ['css/custom.css', '/* comment */\n.card {\n  padding: 10px 10px;\n}'],
    ['js/build/production/main-123.js', 'const keep = 1; // prebuilt'],
    ['js/custom.js', 'function hello(name) {\n  return "hi " + name;\n}'],
    ['js/vendor.min.js', 'var untouched = 1; // min'],
    ['data/info.json', '{\n  "ok": true\n}'],
    ['search.json', '{\n  "skip": true\n}']
  ])
  const written = new Map()
  const mockHexo = {
    env: { cmd: 'generate' },
    theme: {
      config: {
        cdn: { development: false },
        minify: {
          enable: true,
          skip_server: true,
          css: true,
          js: true,
          json: true,
          exclude: ['*.min.js', 'search.json']
        }
      }
    },
    route: {
      list: () => [...store.keys()],
      get: p => Readable.from([store.get(p)]),
      set: (p, v) => written.set(p, v)
    }
  }

  await minifyRoutes(mockHexo)
  assert.equal(written.has('css/index.css'), false, 'Prebuilt css/index.css must be skipped')
  assert.equal(written.has('js/build/production/main-123.js'), false, 'Prebuilt production JS must be skipped')
  assert.equal(written.has('js/vendor.min.js'), false, 'Excluded *.min.js must be skipped')
  assert.equal(written.has('search.json'), false, 'Excluded search.json must be skipped')
  assert.equal(written.get('css/custom.css'), '.card{padding:10px}')
  assert.equal(written.get('js/custom.js'), 'function hello(n){return"hi "+n}')
  assert.equal(written.get('data/info.json'), '{"ok":true}')
})
