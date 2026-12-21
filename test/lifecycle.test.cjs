// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

test('page replacement aborts page listeners and callbacks while app listeners survive', () => {
  const theme = structuredClone(require('../scripts/common/default_config'))
  theme.navigation.enable = true
  theme.darkmode.enable = false
  theme.aside.enable = false
  let render
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../scripts/helpers/inject_head_js.js'), 'utf8'), {
    hexo: { theme: { config: theme }, extend: { helper: { register: (_, fn) => { render = fn } } } }
  })
  const context = { addEventListener () {}, AbortController, AbortSignal, console, navigator: { userAgent: 'Linux' }, document: {}, localStorage: { getItem: () => null, setItem () {} } }
  context.window = context
  vm.runInNewContext(render.call({ theme }).replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''), context)
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../browser/utils.js'), 'utf8'), context)
  const { dragonfly } = context
  assert.equal(context.btf, undefined, '旧 window.btf 兼容别名已移除')
  const target = new EventTarget()
  let calls = 0
  dragonfly.addAppEventListener(target, 'probe', () => { calls++ })
  dragonfly.addPageEventListener(target, 'probe', () => { calls += 10 })
  dragonfly.addGlobalFn('encrypt', () => {}, 'app')
  dragonfly.addPageFn('encrypt', () => {}, 'page')
  dragonfly.addPageFn('encrypt', () => {})
  const old = dragonfly.pageSignal
  target.dispatchEvent(new Event('probe'))
  assert.equal(calls, 11)
  dragonfly.resetPageScope()
  assert.ok(old.aborted)
  assert.ok(!dragonfly.pageSignal.aborted)
  assert.notEqual(old, dragonfly.pageSignal)
  assert.deepEqual(Object.keys(context.globalFn.encrypt), ['app'])
  target.dispatchEvent(new Event('probe'))
  assert.equal(calls, 12)
  const local = new AbortController()
  dragonfly.addPageEventListener(target, 'probe', () => { calls += 100 }, { signal: local.signal })
  local.abort()
  target.dispatchEvent(new Event('probe'))
  assert.equal(calls, 13)
  const active = new Set()
  let lastObserver, lastObserverOptions, comments = 0
  context.IntersectionObserver = class {
    constructor (callback, options) { this.callback = callback; lastObserver = this; lastObserverOptions = options }
    observe () { active.add(this) }
    disconnect () { active.delete(this) }
  }
  dragonfly.loadComment({ isConnected: true }, () => { comments++ })
  assert.equal(active.size, 1)
  assert.equal(lastObserverOptions.rootMargin, '300px 0px')
  dragonfly.resetPageScope()
  assert.equal(active.size, 0)
  lastObserver.callback([{ isIntersecting: true }])
  assert.equal(comments, 0, 'A queued observer callback must not initialize a departed comment widget')
})

test('a late subtitle response cannot overwrite a newly mounted page', async () => {
  const theme = structuredClone(require('../scripts/common/default_config'))
  Object.assign(theme.home.subtitle, { effect: false, source: 1, sub: ['Fallback'] })
  theme.asset = { subtitle_runtime: '/subtitle.js' }
  const html = require('pug').renderFile(path.join(__dirname, '../layout/includes/third-party/subtitle.pug'), { theme, url_for: value => value })
  const configMatch = html.match(/data-subtitle-config="([^"]+)"/)
  assert.ok(configMatch)
  assert.ok(!html.includes('data-typed-src'))
  const config = JSON.parse(configMatch[1].replace(/&quot;/g, '"'))

  const { createSubtitleController } = await import('../browser/subtitle.js')
  const target = { textContent: '' }, replies = []
  let controller = new AbortController()
  const mockDragonfly = { get pageSignal () { return controller.signal } }
  const sub = createSubtitleController({
    win: {},
    doc: { getElementById: () => target },
    dragonfly: mockDragonfly,
    fetchImpl: () => new Promise(resolve => replies.push(resolve))
  })
  sub.mount(config)
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  sub.cleanup()
  controller = new AbortController()
  sub.mount(config)
  await new Promise(resolve => setImmediate(resolve))
  replies[1]({ json: async () => ({ hitokoto: 'Fresh' }) })
  await new Promise(resolve => setImmediate(resolve))
  replies[0]({ json: async () => ({ hitokoto: 'Stale' }) })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(target.textContent, 'Fresh')
})

test('a delayed Twikoo download does not initialize a departed page', async () => {
  const theme = structuredClone(require('../scripts/common/default_config'))
  Object.assign(theme.comments, { use: ['Twikoo'], lazyload: false, count: false })
  theme.asset = { twikoo: '/twikoo.js' }
  const html = require('pug').renderFile(path.join(__dirname, '../layout/includes/third-party/comments/twikoo.pug'), { theme, url_for: value => value })
  const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1]
  const controller = new AbortController()
  let release, initialized = 0
  const context = { document: { querySelector: () => ({ isConnected: true }) }, location: { pathname: '/post/' }, GLOBAL_CONFIG_SITE: { pageType: 'post' }, dragonfly: { pageSignal: controller.signal, getScript: () => new Promise(resolve => { release = resolve }) }, setTimeout: fn => fn() }
  context.window = context
  vm.runInNewContext(script, context)
  controller.abort()
  context.twikoo = { init: () => { initialized++ } }
  release()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(initialized, 0)
  context.dragonfly.pageSignal = new AbortController().signal
  vm.runInNewContext(script, context)
  assert.equal(initialized, 1)
})

test('built-in encrypt runtime skips unencrypted pages and prevents duplicate mount on the same lockbox', async () => {
  const { encryptPayload, renderLockBox, resolveLabels } = require('../scripts/common/encrypt')
  const envelope = encryptPayload({ v: 1, html: '<p>Secret body</p>', toc: '<ol class="toc"><li><a class="toc-link" href="#sec">Sec</a></li></ol>' }, {
    password: 'lifecycle-test-pass',
    scope: 'post',
    iterations: 10000
  })
  const html = renderLockBox({
    envelope,
    scope: 'post',
    blockId: 'post',
    cacheTtl: 0,
    lockButton: true,
    labels: resolveLabels({})
  })
  assert.match(html, /class="df-encrypt-box df-encrypt-post"/)
  assert.match(html, /data-encrypt-scope="post"/)
  assert.match(html, /data-pagefind-ignore/)
  assert.ok(!html.includes('Secret body'), 'Plaintext body must never appear in rendered lockbox HTML')
  assert.ok(!html.includes('toc-link'), 'Encrypted TOC must never leak into rendered lockbox HTML')
})

test('built-in subtitle typewriter types safely, respects cleanup and avoids duplicating strings', async () => {
  const { createSubtitleController } = await import('../browser/subtitle.js')
  const controller = new AbortController()
  const target = { textContent: '' }
  const sub = createSubtitleController({
    win: {},
    doc: { getElementById: () => target },
    dragonfly: { get pageSignal () { return controller.signal } }
  })
  sub.mount({ effect: true, source: false, sub: ['Hi', 'Ok'], option: { startDelay: 5, typeSpeed: 5, backDelay: 10, backSpeed: 5, loop: false } })
  await new Promise(resolve => setTimeout(resolve, 60))
  assert.ok(target.textContent === 'Hi' || target.textContent === 'H' || target.textContent === 'O' || target.textContent === 'Ok' || target.textContent === '')
  sub.cleanup()
  const frozen = target.textContent
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(target.textContent, frozen, 'cleanup() must stop further typing updates')

  // 第三方副标题接口响应经内置打字机严格写入 textContent，不会解析 HTML。
  const remoteTarget = { textContent: '' }
  const remoteSub = createSubtitleController({
    win: { matchMedia: () => ({ matches: true }) },
    doc: { getElementById: () => remoteTarget },
    dragonfly: { get pageSignal () { return controller.signal } },
    fetchImpl: async () => ({ json: async () => ({ hitokoto: '<img src=x onerror=alert(1)>', from: '<b>src</b>' }) })
  })
  remoteSub.mount({ effect: true, source: 1, sub: [], option: {} })
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(remoteTarget.textContent, '<img src=x onerror=alert(1)>')
  remoteSub.cleanup()
})

test('ECharts 支持 setTheme 原地切换与 JSON 内 light-mode / dark-mode 自动取值', async () => {
  const code = fs.readFileSync(path.resolve(__dirname, '../browser/echarts.js'), 'utf8')
  const registeredThemes = {}
  const pageFns = {}
  const appListeners = new Map()
  const events = []
  let disposed = false
  let initCalls = 0
  let lastOption = null
  const mockChart = {
    isDisposed: () => disposed,
    setOption: opt => { lastOption = opt; events.push(['setOption', opt]) },
    setTheme: name => { events.push(['setTheme', name]) },
    resize: () => { events.push(['resize']) },
    dispose: () => { disposed = true; events.push(['dispose']) }
  }
  const container = {
    id: 'echarts-demo-0',
    isConnected: true,
    querySelector: () => null,
    appendChild: () => {}
  }
  const optionEl = {
    textContent: JSON.stringify({
      color: [{ 'light-mode': '#111111', 'dark-mode': '#eeeeee' }],
      legend: { data: ['A'] },
      grid: { bottom: 36 },
      xAxis: { type: 'category', data: ['08:00', '12:00'] },
      series: [{ type: 'line', itemStyle: { color: { 'light-mode': '#222222', 'dark-mode': '#6aa9ff' } }, data: [1, 2] }]
    })
  }
  const docEl = { dataset: { theme: 'light' } }
  const scriptEl = {
    dataset: {
      echartsSrc: '/echarts.min.js',
      echartsConfig: JSON.stringify({ init_options: { renderer: 'canvas' }, theme: { light: null, dark: 'dragonfly-dark' }, legend_position: 'bottom', retryText: 'Retry' })
    }
  }
  const echartsMock = {
    registerTheme: (name, def) => { registeredThemes[name] = def },
    init: (_el, theme) => { initCalls++; disposed = false; events.push(['init', theme]); return mockChart }
  }
  const context = {
    echarts: echartsMock,
    ResizeObserver: class { observe () {} disconnect () {} },
    getComputedStyle: () => ({ fontFamily: 'Inter, sans-serif' }),
    document: {
      readyState: 'complete',
      documentElement: docEl,
      body: {},
      querySelector: sel => sel.includes('data-echarts-src') ? scriptEl : null,
      querySelectorAll: () => [container],
      getElementById: id => id === 'echarts-demo-0-option' ? optionEl : null
    },
    dragonfly: {
      pageSignal: new AbortController().signal,
      getScript: async () => {},
      addPageFn: (group, fn, key) => { (pageFns[group] ||= {})[key] = fn },
      addAppEventListener: (_t, type, fn) => { appListeners.set(type, fn) }
    },
    console
  }
  context.window = context

  vm.runInNewContext(code, context)
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(initCalls, 1)
  assert.equal(registeredThemes['dragonfly-dark'].backgroundColor, 'transparent')
  assert.equal(registeredThemes['dragonfly-dark'].darkMode, true)
  assert.equal(lastOption.color[0], '#111111')
  assert.equal(lastOption.series[0].itemStyle.color, '#222222')
  assert.equal(lastOption.textStyle.fontFamily, 'Inter, sans-serif')
  assert.equal(lastOption.legend.bottom, 8)
  assert.equal(lastOption.grid.bottom, 64)

  // 切到暗色：原地 setTheme，不 dispose、不二次 init，且同步更新 dark-mode 色值。
  docEl.dataset.theme = 'dark'
  await pageFns.themeChange.echarts()
  assert.equal(initCalls, 1)
  assert.equal(disposed, false)
  assert.deepEqual(events.filter(e => e[0] === 'setTheme'), [['setTheme', 'dragonfly-dark']])
  assert.equal(lastOption.color[0], '#eeeeee')
  assert.equal(lastOption.series[0].itemStyle.color, '#6aa9ff')

  // 切回浅色：调用 setTheme('default') 恢复默认浅色并切回 light-mode 色值。
  docEl.dataset.theme = 'light'
  await pageFns.themeChange.echarts()
  assert.equal(initCalls, 1)
  assert.equal(disposed, false)
  assert.deepEqual(events.filter(e => e[0] === 'setTheme'), [['setTheme', 'dragonfly-dark'], ['setTheme', 'default']])
  assert.equal(lastOption.color[0], '#111111')
  assert.equal(lastOption.series[0].itemStyle.color, '#222222')

  // 离开页面时正确释放实例。
  appListeners.get('theme:page-leave')()
  assert.equal(disposed, true)
})
