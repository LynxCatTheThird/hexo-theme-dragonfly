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
  let lastObserver, comments = 0
  context.IntersectionObserver = class {
    constructor (callback) { this.callback = callback; lastObserver = this }
    observe () { active.add(this) }
    disconnect () { active.delete(this) }
  }
  dragonfly.loadComment({ isConnected: true }, () => { comments++ })
  assert.equal(active.size, 1)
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

test('mountEncryptedArticle loads hexo-blog-encrypt on Swup navigation and prevents premature form reload', async () => {
  const { mountEncryptedArticle } = await import('../browser/modules/encrypt.js')
  assert.equal(mountEncryptedArticle(null), false)
  assert.equal(mountEncryptedArticle({ querySelector: () => null }), false)

  const listeners = new Map()
  const form = {
    isConnected: true,
    requestSubmitCount: 0,
    requestSubmit () { this.requestSubmitCount++ }
  }
  const container = {
    isConnected: true,
    nextElementSibling: { tagName: 'SCRIPT', getAttribute: attr => attr === 'src' ? '/lib/hbe.test.js' : null },
    querySelector: sel => sel === 'form' ? form : null
  }
  const article = { querySelector: sel => sel === '.hbe-container' ? container : null }
  let controller = new AbortController()
  let resolveScript
  const loadedUrls = []
  const win = {}
  const dragonfly = {
    get pageSignal () { return controller.signal },
    addPageEventListener (el, event, fn) {
      listeners.set(event, fn)
      controller.signal.addEventListener('abort', () => listeners.delete(event), { once: true })
    },
    getScript (url) {
      loadedUrls.push(url)
      return new Promise(resolve => { resolveScript = resolve })
    }
  }

  assert.equal(mountEncryptedArticle(article, { win, dragonfly }), true)
  assert.deepEqual(loadedUrls, ['/lib/hbe.test.js'])

  let prevented = false
  listeners.get('submit')({ preventDefault () { prevented = true } })
  assert.equal(prevented, true, 'Submitting before hbe.js finishes loading must prevent native reload')

  let initCalls = 0
  win.hexoBlogEncrypt = { init (root) { assert.equal(root, article); initCalls++ } }
  resolveScript()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(initCalls, 1)
  assert.equal(form.requestSubmitCount, 1)

  assert.equal(mountEncryptedArticle(article, { win, dragonfly }), true)
  assert.equal(loadedUrls.length, 1, 'Already-loaded hexoBlogEncrypt reuses existing init without refetching')
  assert.equal(initCalls, 2)

  delete win.hexoBlogEncrypt
  controller = new AbortController()
  assert.equal(mountEncryptedArticle(article, { win, dragonfly }), true)
  controller.abort()
  win.hexoBlogEncrypt = { init () { initCalls++ } }
  resolveScript()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(initCalls, 2, 'Aborted page must not initialize late hbe script')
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
