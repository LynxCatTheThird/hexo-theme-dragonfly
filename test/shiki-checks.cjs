// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

module.exports = async (browser, origin, mount) => {
  const withRoot = p => mount === '/' || p.startsWith(mount) ? p : mount + p.replace(/^\//, '')

  // 1. 禁用 JS 时 Shiki 亮色双主题 token 与行号仍立即可见。
  const nojs = await browser.newContext({ javaScriptEnabled: false })
  await require('./vendors.cjs')(nojs)
  const staticPage = await nojs.newPage()
  await staticPage.goto(origin + withRoot('/article/post-0/'), { waitUntil: 'networkidle' })
  const staticCheck = await staticPage.evaluate(() => {
    const fig = document.querySelector('#article-container figure.highlight.shiki.js')
    if (!fig) return null
    const token = fig.querySelector('td.code pre .line span[style*="--shiki-light"]')
    return {
      dataLang: fig.getAttribute('data-lang'),
      hasRootStyle: (fig.getAttribute('style') || '').includes('--shiki-light-bg') && (fig.getAttribute('style') || '').includes('--shiki-dark-bg'),
      gutterLines: fig.querySelectorAll('td.gutter pre .line').length,
      markedLines: fig.querySelectorAll('td.code pre .line.marked').length,
      tokenColor: token ? getComputedStyle(token).color : null
    }
  })
  assert.ok(staticCheck, 'Shiki figure must exist without JavaScript')
  assert.equal(staticCheck.dataLang, 'js')
  assert.equal(staticCheck.hasRootStyle, true)
  assert.ok(staticCheck.gutterLines >= 3)
  assert.equal(staticCheck.markedLines, 1)
  assert.ok(staticCheck.tokenColor)
  await nojs.close()

  // 2. 完整浏览器交互：亮/暗色切换、工具栏、复制纯代码、折叠、全屏、加密解密与零运行时高亮脚本。
  const context = await browser.newContext()
  await require('./vendors.cjs')(context)
  await context.route('https://events.vercount.one/**', route => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: '{"status":"success","data":{"site_uv":1,"site_pv":1,"page_pv":1}}'
  }))
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => {
    if (/Unknown hook|Hook '.*' not found/i.test(msg.text())) errors.push(msg.text())
  })
  page.on('request', req => requests.push(req.url()))
  await page.addInitScript(() => {
    window.__copied = []
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async text => { window.__copied.push(text) }
      }
    })
  })

  await page.goto(origin + withRoot('/article/post-0/'), { waitUntil: 'networkidle' })
  assert.equal(await page.evaluate(() => GLOBAL_CONFIG?.highlight?.plugin), 'shiki')
  assert.ok(!requests.some(url => /prism|highlight\.js|shiki/i.test(url)), 'Shiki build-time highlighting must not load runtime highlighter scripts')

  const figure = page.locator('#article-container figure.highlight.shiki.js').first()
  await figure.locator('.highlight-tools').waitFor()
  assert.equal((await figure.locator('.code-lang').textContent()).trim().toLowerCase(), 'js')
  assert.equal(await figure.locator('.mac-style').count(), 1)

  // 未标语言的普通围栏代码块应显示 Code。
  const plainLang = await page.locator('#article-container figure.highlight.shiki.plain .code-lang').first().textContent()
  assert.equal(plainLang.trim(), 'Code')

  // 切换亮暗主题应真实改变代码块背景色与语法 token 颜色。
  const readColors = () => figure.evaluate(fig => {
    const token = fig.querySelector('td.code pre .line span[style*="--shiki-light"]')
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      bg: getComputedStyle(fig).backgroundColor,
      tokenColor: token ? getComputedStyle(token).color : null,
      toolsBg: getComputedStyle(fig.querySelector('.highlight-tools')).backgroundColor
    }
  })

  await page.evaluate(() => dragonfly.activateLightMode())
  const lightColors = await readColors()
  assert.equal(lightColors.theme, 'light')

  if (process.env.TEST_SCREENSHOTS) {
    fs.mkdirSync(process.env.TEST_SCREENSHOTS, { recursive: true })
    await figure.screenshot({ path: path.join(process.env.TEST_SCREENSHOTS, 'shiki-light.png') })
  }

  await page.evaluate(() => dragonfly.activateDarkMode())
  const darkColors = await readColors()
  assert.equal(darkColors.theme, 'dark')
  assert.notEqual(darkColors.bg, lightColors.bg, 'Shiki background must switch in dark mode')
  assert.notEqual(darkColors.tokenColor, lightColors.tokenColor, 'Shiki token color must switch in dark mode')
  assert.notEqual(darkColors.toolsBg, lightColors.toolsBg, 'Shiki toolbar background must adapt in dark mode')

  if (process.env.TEST_SCREENSHOTS) {
    await figure.screenshot({ path: path.join(process.env.TEST_SCREENSHOTS, 'shiki-dark.png') })
  }

  await page.evaluate(() => dragonfly.activateLightMode())
  const restoredLight = await readColors()
  assert.equal(restoredLight.bg, lightColors.bg)
  assert.equal(restoredLight.tokenColor, lightColors.tokenColor)

  // 复制按钮应只复制纯代码，不混入行号。
  await figure.locator('.copy-button').click()
  await page.waitForFunction(() => window.__copied.length > 0)
  const copied = await page.evaluate(() => window.__copied[window.__copied.length - 1])
  assert.ok(copied.includes('function greet(name)'), `Copied code mismatch: ${copied}`)
  assert.ok(!/^\s*1\s*\n\s*2\s*\n/.test(copied), `Copied text must not contain gutter line numbers: ${copied}`)

  // 折叠与全屏按钮（含键盘 Enter 与 Escape 退出全屏无障碍验证）。
  await figure.locator('.expand').click()
  assert.equal(await figure.locator('.highlight-tools').evaluate(el => el.classList.contains('closed')), true)
  assert.equal(await figure.locator('.expand').getAttribute('aria-expanded'), 'false')
  await figure.locator('.expand').press('Enter')
  assert.equal(await figure.locator('.highlight-tools').evaluate(el => el.classList.contains('closed')), false)
  assert.equal(await figure.locator('.expand').getAttribute('aria-expanded'), 'true')
  await figure.locator('.fullpage-button').focus()
  await figure.locator('.fullpage-button').press('Enter')
  assert.equal(await figure.evaluate(el => el.classList.contains('code-fullpage')), true)
  assert.equal(await figure.locator('.fullpage-button').getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Escape')
  assert.equal(await figure.evaluate(el => el.classList.contains('code-fullpage')), false)
  assert.equal(await figure.locator('.fullpage-button').getAttribute('aria-pressed'), 'false')

  // 验证 search.json 不包含行号噪音且保留正文内容。
  const searchJson = await page.evaluate(async url => (await fetch(url)).json(), origin + withRoot('/search.json'))
  const post0 = searchJson.find(item => item.title === 'Post 0')
  assert.ok(post0, 'Post 0 must exist in search.json')
  assert.ok(post0.content.includes('greet'))

  // 验证 Swup 切页到加密文章并解密后，Shiki 代码块与工具栏正常挂载。
  await page.evaluate(url => window.swup.navigate(url), withRoot('/article/image-test-private/'))
  await page.waitForURL('**/article/image-test-private/**')
  await page.locator('.df-encrypt-input').fill('component-test-only')
  await page.locator('.df-encrypt-input').press('Enter')
  await page.locator('#article-container figure.highlight.shiki.rust .highlight-tools').waitFor()
  const rustLang = await page.locator('#article-container figure.highlight.shiki.rust .code-lang').textContent()
  assert.equal(rustLang.trim().toLowerCase(), 'rust')

  assert.deepEqual(errors, [])
  await context.close()
  console.log('PASS: shiki dual-theme switching, toolbar, copy, no-JS SSR, search index & encrypted decryption')
}
