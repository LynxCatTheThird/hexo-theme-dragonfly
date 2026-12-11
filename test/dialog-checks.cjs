// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const services = async context => {
  await require('./vendors.cjs')(context)
  await context.route('https://events.vercount.one/**', route => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' }, body: '{"status":"success","data":{"site_uv":1,"site_pv":1,"page_pv":1}}' }))
}

module.exports = async (browser, origin, mount = '/', provider = 'minisearch') => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await services(context)
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => route.request().resourceType() === 'image' ? route.abort() : route.fallback())
    await page.goto(origin + mount, { waitUntil: 'networkidle' })
    const opener = page.getByRole('button', { name: 'Search', exact: true })
    const dialog = page.getByRole('dialog', { name: 'Search', exact: true })
    const input = page.locator('dialog.search-dialog input[type=search]')
    const focusInput = () => page.waitForFunction(() => document.activeElement?.matches('dialog[open] input'))
    const unlocked = async () => assert.notEqual(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden')
    await opener.focus()
    await page.keyboard.press('Enter')
    await focusInput()
    assert.ok(await dialog.evaluate(el => el.matches(':modal')))
    const desktopBox = await dialog.boundingBox()
    assert.ok(desktopBox && desktopBox.width >= 700, `Expected widened command-palette dialog (>=700px), got ${desktopBox?.width}`)
    for (const key of ['Shift+Tab', 'Tab', 'Tab', 'Shift+Tab']) {
      await page.keyboard.press(key)
      const focus = await dialog.evaluate(el => ({ inside: el.contains(document.activeElement), tag: document.activeElement.tagName, id: document.activeElement.id, documentFocused: document.hasFocus() }))
      assert.ok(focus.inside || (!focus.documentFocused && focus.tag === 'BODY'), `Modal focus after ${key}: ${JSON.stringify(focus)}`)
    }
    await input.focus()
    await opener.evaluate(el => el.focus())
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'Background controls must remain inert')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await opener.evaluate(el => el === document.activeElement))
    await unlocked()
    await page.keyboard.press('Control+k')
    await focusInput()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await unlocked()
    await opener.click()
    await focusInput()
    await page.mouse.click(5, 5)
    await dialog.waitFor({ state: 'hidden' })
    await unlocked()
    await opener.click()
    await focusInput()
    const query = 'unlikely-zzzz"><img src=x onerror=alert(1)>'
    await input.fill(query)
    const empty = page.locator(`#${provider}-stats`)
    await empty.filter({ hasText: query }).waitFor()
    assert.equal(await dialog.locator('img').count(), 0)
    await input.fill('AlphaTag')
    const clearBtn = dialog.locator('.search-clear-button')
    await clearBtn.waitFor({ state: 'visible' })
    const tagItem = page.locator('.search-hit-item', { has: page.locator('a[href*="/article/post-0/"]') }).first()
    await tagItem.waitFor()
    const tagMeta = tagItem.locator('.search-result-meta')
    await tagMeta.waitFor()
    assert.ok((await tagMeta.textContent()).includes('Tech'))
    assert.ok((await tagMeta.textContent()).includes('#AlphaTag'))
    assert.ok(await tagMeta.locator('.search-meta-tag.is-matched mark.search-keyword').count() >= 1)

    // 点击卡片中的 #AlphaTag 触发标签快筛，并可用清空按钮清空关键词继续按标签浏览。
    await tagMeta.locator('button[data-search-tag="AlphaTag"]').click()
    await dialog.locator('[data-clear-tag]').waitFor({ state: 'visible' })
    await clearBtn.click()
    assert.equal(await input.inputValue(), '')
    await clearBtn.waitFor({ state: 'hidden' })
    await page.locator('.search-hit-item a[href*="/article/post-0/"]').first().waitFor()

    // 切换分类快筛芯片（空查询浏览 Tech 分类），然后切回全部。
    await dialog.locator('[data-clear-tag]').click()
    await dialog.locator('[data-filter-category="Tech"]').click()
    await page.locator('.search-hit-item a[href*="/article/post-0/"]').first().waitFor()
    await dialog.locator('[data-filter-all]').click()

    // 小节锚点子结果验证（MiniSearch / Fuse / Pagefind 均应支持 #anchor 直达）。
    await input.fill('Search Anchor Section')
    const subLink = page.locator('.search-sub-result-link[href*="#"]').first()
    await subLink.waitFor()

    // 先清空旧查询再输入 Post 0，避免防抖窗口内误命中上一轮 post-0 结果。
    await clearBtn.click()
    await input.fill('Post 0')
    const hitItem = page.locator('.search-hit-item', { has: page.locator('a[href*="/article/post-0/"]') }).first()
    const hit = hitItem.locator('a.search-hit-link').first()
    await hit.waitFor()
    assert.ok((await hitItem.locator('.search-result-meta').textContent()).includes('#BetaTag'))
    if (process.env.TEST_SCREENSHOTS) {
      fs.mkdirSync(process.env.TEST_SCREENSHOTS, { recursive: true })
      await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOTS, `${provider}-dialog-light.png`), animations: 'disabled' })
    }
    await hit.click()
    await page.waitForURL(url => url.pathname === mount + 'article/post-0/')
    await dialog.waitFor({ state: 'hidden' })
    await unlocked()
    await page.evaluate(() => dragonfly.activateDarkMode())
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await opener.click()
    await focusInput()
    // 点击结果后应记录最近搜索历史并在零查询态展示。
    const historyItem = dialog.locator('.search-history-item', { hasText: 'Post 0' }).first()
    await historyItem.waitFor({ state: 'visible' })
    assert.equal(await dialog.evaluate(el => getComputedStyle(el).animationName), 'none')
    if (process.env.TEST_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOTS, `${provider}-dialog-dark.png`) })
    await dialog.evaluate(el => el.remove())
    await unlocked()
    assert.deepEqual(errors, [])
  } finally { await context.close() }

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  await services(mobile)
  try {
    const page = await mobile.newPage()
    await page.goto(origin + mount, { waitUntil: 'networkidle' })
    const opener = page.getByRole('button', { name: 'Search', exact: true })
    await opener.tap()
    const dialog = page.getByRole('dialog', { name: 'Search', exact: true })
    await dialog.waitFor()
    await dialog.locator('input[type=search]').waitFor()
    await page.setViewportSize({ width: 390, height: 500 })
    await page.waitForFunction(() => {
      const box = document.querySelector('dialog[open]').getBoundingClientRect()
      return box.width <= 390 && box.height <= 500
    })
    const box = await dialog.boundingBox()
    assert.ok(box.width <= 390 && box.height <= 500)
    assert.ok(await dialog.locator('input[type=search]').isVisible())
    if (process.env.TEST_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.TEST_SCREENSHOTS, `${provider}-dialog-touch.png`) })
    await dialog.getByRole('button', { name: 'Close search', exact: true }).tap()
    await dialog.waitFor({ state: 'hidden' })
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden')
    assert.ok(await opener.evaluate(el => el === document.activeElement))
  } finally { await mobile.close() }
  console.log(`PASS: ${provider} dialog keyboard focus, Escape, backdrop, return focus, escaped empty results, navigation, touch, dark mode and reduced motion`)
}
