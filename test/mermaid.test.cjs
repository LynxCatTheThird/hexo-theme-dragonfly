// SPDX-License-Identifier: Apache-2.0
// Dragonfly 测试文件；来源与署名见 NOTICE。
'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { renderMermaidHtml, clearMermaidCache } = require('../scripts/common/mermaid')

test('Mermaid 13 SSR 默认生成浅色与深色双套内联 SVG 且 ID 不冲突', async () => {
  clearMermaidCache()
  const html = '<div class="mermaid-wrap"><pre class="mermaid-src" data-config="{}" hidden>\n  flowchart LR\n    A[Start] --&gt; B[Done]\n</pre></div>'
  const out = await renderMermaidHtml(html, {
    mermaidConfig: {
      theme: { light: 'default', dark: 'dark' },
      options: { fontFamily: 'monospace' }
    },
    darkmodeEnabled: true
  })

  assert.ok(out.includes('class="mermaid-wrap mermaid-ssr"'))
  assert.ok(out.includes('data-mermaid-ssr="1"'))
  assert.ok(out.includes('<div class="mermaid-svg mermaid-svg-light"><svg'))
  assert.ok(out.includes('<div class="mermaid-svg mermaid-svg-dark"><svg'))
  assert.ok(!out.includes('class="mermaid-src"'))
  assert.ok(out.includes('monospace'))

  const ids = [...out.matchAll(/(?<![-\w])id="([^"]+)"/g)].map(m => m[1])
  assert.equal(ids.length, 2)
  assert.notEqual(ids[0], ids[1])

  // 浅色与深色 SVG 主题变量不同
  const lightSvg = out.match(/mermaid-svg-light">([\s\S]*?)<\/div>/)?.[1]
  const darkSvg = out.match(/mermaid-svg-dark">([\s\S]*?)<\/div>/)?.[1]
  assert.ok(lightSvg && darkSvg)
  assert.notEqual(lightSvg, darkSvg)
})

test('Mermaid SSR 在禁用暗色、同主题或单块指定 theme 时仅输出单套 SVG', async () => {
  clearMermaidCache()
  const src = '<div class="mermaid-wrap"><pre class="mermaid-src" data-config="{}" hidden>graph TD\n  A --&gt; B</pre></div>'

  const noDark = await renderMermaidHtml(src, {
    mermaidConfig: { theme: { light: 'default', dark: 'dark' } },
    darkmodeEnabled: false
  })
  assert.ok(noDark.includes('<div class="mermaid-svg"><svg'))
  assert.ok(!noDark.includes('mermaid-svg-dark'))

  const sameTheme = await renderMermaidHtml(src, {
    mermaidConfig: { theme: { light: 'neutral', dark: 'neutral' } },
    darkmodeEnabled: true
  })
  assert.ok(sameTheme.includes('<div class="mermaid-svg"><svg'))
  assert.ok(!sameTheme.includes('mermaid-svg-dark'))

  const pinnedBlock = '<div class="mermaid-wrap"><pre class="mermaid-src" data-config="{&quot;theme&quot;:&quot;forest&quot;}" hidden>graph TD\n  A --&gt; B</pre></div>'
  const pinnedOut = await renderMermaidHtml(pinnedBlock, {
    mermaidConfig: { theme: { light: 'default', dark: 'dark' } },
    darkmodeEnabled: true
  })
  assert.ok(pinnedOut.includes('<div class="mermaid-svg"><svg'))
  assert.ok(!pinnedOut.includes('mermaid-svg-dark'))
})

test('Mermaid SSR 按 code_write 开关处理 fenced mermaid 代码块', async () => {
  clearMermaidCache()
  const fenced = '<pre><code class="language-mermaid">sequenceDiagram\n  Alice-&gt;&gt;Bob: Hi</code></pre>'

  const disabled = await renderMermaidHtml(fenced, {
    mermaidConfig: { code_write: false, theme: { light: 'default', dark: 'dark' } }
  })
  assert.equal(disabled, fenced)

  const enabled = await renderMermaidHtml(fenced, {
    mermaidConfig: { code_write: true, theme: { light: 'default', dark: 'dark' } }
  })
  assert.ok(enabled.includes('data-mermaid-ssr="1"'))
  assert.ok(enabled.includes('mermaid-svg-light'))
  assert.ok(enabled.includes('mermaid-svg-dark'))
  assert.ok(!enabled.includes('<code class="language-mermaid">'))
})

test('Mermaid SSR 同页重复图表生成唯一 SVG ID 且全局选项不跨次泄露', async () => {
  clearMermaidCache()
  const block = '<div class="mermaid-wrap"><pre class="mermaid-src" data-config="{}" hidden>graph LR\n  X --&gt; Y</pre></div>'

  const dupOut = await renderMermaidHtml(block + '\n' + block, {
    mermaidConfig: {
      theme: { light: 'default', dark: 'dark' },
      options: { fontFamily: 'Fira Code' }
    }
  })
  const ids = [...dupOut.matchAll(/(?<![-\w])id="([^"]+)"/g)].map(m => m[1])
  assert.equal(ids.length, 4)
  assert.equal(new Set(ids).size, 4)
  assert.ok(dupOut.includes('Fira Code'))

  const plainOut = await renderMermaidHtml(block, {
    mermaidConfig: { theme: { light: 'default', dark: 'dark' }, options: {} }
  })
  assert.ok(!plainOut.includes('Fira Code'))
})

test('Mermaid SSR 语法错误时记录警告并保留原始 mermaid-src 回退', async () => {
  clearMermaidCache()
  const warnings = []
  const broken = '<div class="mermaid-wrap"><pre class="mermaid-src" data-config="{}" hidden>definitely not mermaid !!!</pre></div>'

  const out = await renderMermaidHtml(broken, {
    mermaidConfig: { theme: { light: 'default', dark: 'dark' } },
    log: { warn: msg => warnings.push(msg) },
    sourceLabel: '_posts/broken.md'
  })
  assert.equal(out, broken)
  assert.equal(warnings.length, 1)
  assert.ok(warnings[0].includes('_posts/broken.md'))
})

test('Mermaid 过滤器在 priority 80 注册并尊重 render: server / client', async () => {
  const registered = []
  const origHexo = global.hexo
  global.hexo = {
    theme: {
      config: {
        darkmode: { enable: true },
        charts: {
          mermaid: {
            enable: true,
            render: 'server',
            code_write: false,
            theme: { light: 'default', dark: 'dark' },
            options: {}
          }
        }
      }
    },
    log: { warn () {} },
    extend: {
      filter: {
        register (name, fn, priority) {
          registered.push({ name, fn, priority })
        }
      }
    }
  }
  try {
    delete require.cache[require.resolve('../scripts/filters/mermaid')]
    require('../scripts/filters/mermaid')
    assert.equal(registered.length, 1)
    assert.equal(registered[0].name, 'after_post_render')
    assert.equal(registered[0].priority, 80)

    const sample = '<div class="mermaid-wrap"><pre class="mermaid-src" data-config="{}" hidden>graph TD\n  A --&gt; B</pre></div>'
    const ssrPost = await registered[0].fn({ content: sample, source: 'a.md' })
    assert.ok(ssrPost.content.includes('data-mermaid-ssr="1"'))

    global.hexo.theme.config.charts.mermaid.render = 'client'
    const clientPost = await registered[0].fn({ content: sample, source: 'b.md' })
    assert.equal(clientPost.content, sample)
  } finally {
    global.hexo = origHexo
    delete require.cache[require.resolve('../scripts/filters/mermaid')]
  }
})
