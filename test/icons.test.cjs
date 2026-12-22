// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const vm = require('node:vm')
const fs = require('node:fs')
const { createRequire } = require('node:module')
const pug = require('pug')

const {
  deduplicateBodyWrapSvgs,
  resolveFaIcon,
  resolveFaUnicode,
  toMaskDataUri,
  transformIconsHtml
} = require('../scripts/common/icons')
const { compileStyles } = require('../scripts/common/styles')
const defaultConfig = require('../scripts/common/default_config')

function loadPageHelpers () {
  const helpers = {}
  const file = path.resolve(__dirname, '../scripts/helpers/page.js')
  const fakeHexo = {
    config: { timezone: 'Asia/Shanghai', archive_dir: 'archives' },
    theme: { config: structuredClone(defaultConfig) },
    version: '8.1.2',
    extend: {
      helper: {
        register (name, fn) { helpers[name] = fn }
      }
    }
  }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    hexo: fakeHexo,
    require: createRequire(file),
    console
  })
  return helpers
}

test('resolveFaIcon 兼容 FA 4/5/6/7 前缀、历史别名与修饰类', () => {
  const cases = [
    ['fas fa-home fa-fw', 'solid', 'house'],
    ['fas fa-calendar-alt fa-fw post-meta-icon', 'solid', 'calendar-days'],
    ['fas fa-cog fa-spin', 'solid', 'gear'],
    ['fas fa-times', 'solid', 'xmark'],
    ['fas fa-arrows-alt-h', 'solid', 'left-right'],
    ['fas fa-bullhorn fa-shake', 'solid', 'bullhorn'],
    ['fab fa-github', 'brands', 'github'],
    ['far fa-clock', 'regular', 'clock'],
    ['fa fa-area-chart', 'solid', 'chart-area'],
    ['fa-solid fa-up-right-and-down-left-from-center', 'solid', 'up-right-and-down-left-from-center']
  ]
  for (const [cls, expectedStyle, expectedName] of cases) {
    const icon = resolveFaIcon(cls)
    assert.ok(icon, `should resolve ${cls}`)
    assert.equal(icon.style, expectedStyle, cls)
    assert.equal(icon.name, expectedName, cls)
    assert.match(icon.viewBox, /^0 0 \d+ \d+$/)
    assert.ok(icon.d.length > 10)
  }
  assert.equal(resolveFaIcon('plain-class fa-fw'), null)
  assert.equal(resolveFaIcon('fas fa-nonexistent-icon-xyz'), null)
})

test('resolveFaUnicode 与 toMaskDataUri 覆盖全部内置伪元素图标', () => {
  const codes = ['\\f0c4', '\\f0c1', '\\f101', '\\f0a9', '\\f055', '\\f05a', '\\f058', '\\f06a', '\\f056', '\\f1f9', '\\f0d7']
  for (const code of codes) {
    const icon = resolveFaUnicode(code)
    assert.ok(icon, `should resolve unicode ${code}`)
    const uri = toMaskDataUri(icon)
    assert.ok(uri.startsWith('url("data:image/svg+xml,'))
    assert.ok(uri.includes('viewBox='))
  }
  assert.equal(resolveFaUnicode('✦'), null)
  assert.equal(resolveFaUnicode('»'), null)
})

test('transformIconsHtml 原地注入内联 SVG、保持幂等并跳过代码块与脚本', () => {
  const input = [
    '<a href="/"><i class="fas fa-home fa-fw" aria-hidden="true"></i> 首页</a>',
    '<i class="fab fa-github"></i>',
    '<i class="fas fa-star">已有文本</i>',
    '<pre><code><i class="fas fa-home"></i></code></pre>',
    '<script>const x = "<i class=\\"fas fa-home\\"></i>"</script>',
    '<textarea><i class="fas fa-home"></i></textarea>'
  ].join('\n')

  const once = transformIconsHtml(input)
  assert.ok(once.includes('<i class="fas fa-home fa-fw df-svg-icon" aria-hidden="true"><svg aria-hidden="true" viewBox='))
  assert.ok(once.includes('<i class="fab fa-github df-svg-icon"><svg aria-hidden="true" viewBox='))
  // 非空 <i> 与代码块/脚本/文本域内容不被修改。
  assert.ok(once.includes('<i class="fas fa-star">已有文本</i>'))
  assert.ok(once.includes('<pre><code><i class="fas fa-home"></i></code></pre>'))
  assert.ok(once.includes('<script>const x = "<i class=\\"fas fa-home\\"></i>"</script>'))
  assert.ok(once.includes('<textarea><i class="fas fa-home"></i></textarea>'))
  // 重复执行完全幂等。
  assert.equal(transformIconsHtml(once), once)
})

test('deduplicateBodyWrapSvgs 仅对 #body-wrap 内重复图标去重，保持侧栏独立且幂等', () => {
  const page = [
    '<div id="sidebar"><i class="fas fa-home"></i></div>',
    '<div id="body-wrap"><div><i class="fas fa-home"></i><i class="fas fa-home"></i><i class="fas fa-star"></i></div></div>',
    '<div id="rightside"><i class="fas fa-home"></i></div>'
  ].join('')
  const inlined = transformIconsHtml(page)
  const deduped = deduplicateBodyWrapSvgs(inlined)

  assert.ok(deduped.includes('class="df-icon-sprite"'))
  assert.equal((deduped.match(/<symbol id="df-is-/g) || []).length, 1, 'only repeated icon inside #body-wrap becomes a symbol')
  assert.equal((deduped.match(/<use href="#df-is-0"\/>/g) || []).length, 2)
  // #sidebar 和 #rightside 保持独立 <path>，不依赖 #body-wrap 精灵图。
  const sidebarPart = deduped.slice(0, deduped.indexOf('<div id="body-wrap">'))
  const rightsidePart = deduped.slice(deduped.indexOf('<div id="rightside">'))
  assert.ok(sidebarPart.includes('<path fill="currentColor"') && !sidebarPart.includes('<use '))
  assert.ok(rightsidePart.includes('<path fill="currentColor"') && !rightsidePart.includes('<use '))
  // 幂等性。
  assert.equal(deduplicateBodyWrapSvgs(deduped), deduped)
})

test('compileStyles 在 svg 模式下不输出 Font Awesome 字体族并生成 SVG mask，font 模式完整回退', () => {
  const svgCss = compileStyles({
    themeConfig: {
      icons: { mode: 'svg' },
      appearance: { hr_icon: { enable: true, icon: '\\f0c4' } },
      article_style: { beautify: { enable: true, field: 'post', title_prefix_icon: '\\f101' }, note: { icons: true } }
    }
  }).css
  assert.ok(!svgCss.includes('Font Awesome 7 Free'), 'svg mode should not reference FA webfont')
  assert.ok(svgCss.includes('data:image/svg+xml'), 'svg mode should emit SVG mask data URIs')
  assert.ok(svgCss.includes('.df-svg-icon'), 'svg mode should include .df-svg-icon base rules')
  assert.ok(!svgCss.includes('.note:not(.no-icon):before{'), 'untyped notes must not render unmasked solid square')
  assert.ok(svgCss.includes('.note.default:not(.no-icon):not(.icon-padding):before'), 'typed notes keep SVG mask icon and skip custom icon-padding')

  const customGlyphCss = compileStyles({
    themeConfig: {
      icons: { mode: 'svg' },
      appearance: { hr_icon: { enable: true, icon: '✦' } },
      article_style: { beautify: { enable: true, field: 'post', title_prefix_icon: '»' }, note: { icons: false } }
    }
  }).css
  assert.ok(!customGlyphCss.includes('Font Awesome 7 Free'))
  assert.match(customGlyphCss, /--hr-icon:\s*['"](?:✦|\\2726)['"]/)
  assert.ok(customGlyphCss.includes('content:var(--hr-icon)'))

  const fontCss = compileStyles({
    themeConfig: {
      icons: { mode: 'font' },
      appearance: { hr_icon: { enable: true } },
      article_style: { beautify: { enable: true, field: 'post' }, note: { icons: true } }
    }
  }).css
  assert.ok(fontCss.includes('Font Awesome 7 Free'), 'font mode should preserve FA webfont rules')
})

test('head.pug 按 icons.mode 控制 Font Awesome 样式表，并仅为图片横幅输出高优先级 preload', () => {
  const helpers = loadPageHelpers()
  assert.equal(helpers.isBgImageUrl('/img/hero.webp'), true)
  assert.equal(helpers.isBgImageUrl('https://cdn.example.com/a.webp'), true)
  assert.equal(helpers.isBgImageUrl('banner.avif'), true)
  assert.equal(helpers.isBgImageUrl('#49b1f5'), false)
  assert.equal(helpers.isBgImageUrl('rgba(0, 0, 0, 0.5)'), false)
  assert.equal(helpers.isBgImageUrl('linear-gradient(135deg, #fff, #000)'), false)
  assert.equal(helpers.isBgImageUrl('linear-gradient(rgb(0 0 0 / 50%), #000)'), false)
  assert.equal(helpers.isBgImageUrl(null), false)
  assert.equal(helpers.isBgImageUrl(false), false)

  const headFile = path.resolve(__dirname, '../layout/includes/head.pug')
  const renderHead = ({ iconMode = 'svg', topImg = 'https://img.example.com/hero.webp', bannerEnable = true, pageType = 'home' } = {}) => {
    const theme = structuredClone(defaultConfig)
    theme.icons.mode = iconMode
    theme.banner.enable = bannerEnable
    theme.banner.index = topImg
    theme.banner.default = topImg
    theme.asset = {
      main_css: '/css/index.css',
      fontawesome: 'https://cdn.example.com/fa/all.min.css',
      egjs_infinitegrid: 'https://cdn.example.com/ig.js',
      katex: 'https://cdn.example.com/katex.css'
    }
    return pug.renderFile(headFile, {
      doctype: 'html',
      theme,
      config: { title: 'Test', subtitle: '', author: 'Lynx', pretty_urls: { trailing_index: false, trailing_html: false }, root: '/' },
      page: { title: 'Home', top_img: topImg === false ? false : undefined },
      globalPageType: pageType,
      url_for: v => v || '',
      full_url_for: v => v || '',
      open_graph: () => '',
      favicon_tag: () => '',
      urlNoIndex: () => 'https://example.test/',
      partial: () => '',
      fragment_cache: (_, fn) => fn(),
      inject_head_js: () => '',
      injectHtml: () => '',
      needs_katex_css: () => false,
      is_home: () => pageType === 'home',
      _p: k => k,
      findArchivesTitle: () => 'Archives',
      date: () => '2026',
      safeJSON: JSON.stringify,
      resolveTopImg: helpers.resolveTopImg,
      isBgImageUrl: helpers.isBgImageUrl
    })
  }

  const svgHtml = renderHead({ iconMode: 'svg', topImg: 'https://img.example.com/hero.webp' })
  assert.ok(!svgHtml.includes('fa/all.min.css'), 'svg mode should omit Font Awesome stylesheet link')
  assert.ok(
    svgHtml.includes('<link data-swup-theme rel="preload" as="image" href="https://img.example.com/hero.webp" fetchpriority="high">'),
    'image banner should emit high-priority preload link'
  )

  const fontHtml = renderHead({ iconMode: 'font', topImg: '/img/local-hero.webp' })
  assert.ok(fontHtml.includes('fa/all.min.css'), 'font mode should emit Font Awesome stylesheet link')
  assert.ok(
    fontHtml.includes('<link data-swup-theme rel="preload" as="image" href="/img/local-hero.webp" fetchpriority="high">')
  )

  const colorHtml = renderHead({ iconMode: 'svg', topImg: 'linear-gradient(135deg, #111, #333)' })
  assert.ok(!colorHtml.includes('rel="preload" as="image"'), 'gradient banner must not emit image preload')

  const disabledHtml = renderHead({ iconMode: 'svg', topImg: false })
  assert.ok(!disabledHtml.includes('rel="preload" as="image"'), 'disabled top_img must not emit image preload')
})
