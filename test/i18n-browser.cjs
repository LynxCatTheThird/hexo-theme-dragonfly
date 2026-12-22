// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')

const publicDir = process.argv[2]
assert.ok(publicDir, 'publicDir is required')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8'
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
  let filePath = path.join(publicDir, urlPath)
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html')
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404)
    res.end('Not Found')
    return
  }
  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
})

async function main () {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}`
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined })

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    await require('./vendors.cjs')(context)
    await context.route('https://events.vercount.one/**', route => route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' },
      body: '{"status":"success","data":{"site_uv":1,"site_pv":1,"page_pv":1}}'
    }))
    const page = await context.newPage()
    const errors = []
    const failed404 = []
    page.on('pageerror', err => errors.push(`pageerror: ${err.message}`))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`) })
    page.on('response', res => {
      if (res.status() >= 400 && res.url().startsWith(baseUrl)) {
        failed404.push(`${res.status()} ${res.url()}`)
      }
    })

    // 1. 中文默认首页验证
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    assert.ok((await page.title()).includes('中文站点'))
    assert.ok((await page.locator('.card-announcement .announcement_content').textContent()).includes('中文公告'))
    assert.equal(await page.locator('.card-info .site-data a').first().locator('.length-num').textContent(), '2')
    assert.equal(await page.evaluate(() => GLOBAL_CONFIG.minisearch.path), '/search.json')

    const homeHreflangs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll(
      els => els.map(e => [e.getAttribute('hreflang'), e.getAttribute('href')])
    )
    assert.ok(homeHreflangs.some(([l]) => l === 'zh-CN'))
    assert.ok(homeHreflangs.some(([l]) => l === 'en'))
    assert.ok(homeHreflangs.some(([l]) => l === 'ja'))
    assert.ok(homeHreflangs.some(([l]) => l === 'x-default'))

    // 2. 通过语言切换器切换至英文首页（完整页面跳转，更新 lang / 菜单 / 公告 / ui 覆写 / 搜索索引）
    const enLink = page.locator('#nav .i18n-switcher a[hreflang="en"]')
    assert.ok(await enLink.getAttribute('data-no-swup') !== null)
    await Promise.all([
      page.waitForURL(`${baseUrl}/en/`),
      page.evaluate(() => document.querySelector('#nav .i18n-switcher a[hreflang="en"]').click())
    ])
    await page.waitForLoadState('networkidle')

    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    assert.ok((await page.title()).includes('English Site'))
    assert.ok((await page.locator('.card-announcement .announcement_content').textContent()).includes('English Notice'))
    // 验证局部 ui 覆写（aside.articles -> Entries）生效，且其他内置英文键保留
    assert.equal(await page.locator('.card-info .site-data a').first().locator('.headline').textContent(), 'Entries')
    assert.equal(await page.locator('.card-info .site-data a').first().locator('.length-num').textContent(), '2')
    assert.equal(await page.evaluate(() => GLOBAL_CONFIG.minisearch.path), '/search.en.json')

    // 英文搜索只返回英文文档，不泄露仅中文文章
    await page.locator('#search-button button').click()
    await page.locator('#minisearch-search input').fill('SharedPostToken')
    await page.waitForSelector('#minisearch-search .search-result-list .search-result-title')
    const enSearchText = await page.locator('#minisearch-search .search-result-list').textContent()
    assert.ok(enSearchText.includes('Hello World English'))
    assert.ok(!enSearchText.includes('你好世界中文'))

    await page.locator('#minisearch-search input').fill('OnlyChineseSecretToken')
    await page.locator('#minisearch-stats').filter({ hasText: 'OnlyChineseSecretToken' }).waitFor()
    assert.equal(await page.locator('#minisearch-search .search-result-list').count(), 0)
    await page.keyboard.press('Escape')

    // 3. 配对文章直达切换、对称 hreflang、同语言上下篇与相关推荐
    await page.goto(`${baseUrl}/article/shared/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    const postSwitchHref = await page.locator('#nav .i18n-switcher a[hreflang="en"]').getAttribute('href')
    assert.equal(postSwitchHref, '/en/article/shared/')
    const postHreflangs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll(
      els => els.map(e => e.getAttribute('hreflang'))
    )
    assert.deepEqual(postHreflangs.sort(), ['en', 'x-default', 'zh-CN'])

    // 相关推荐与上下篇不含英文文章
    const zhBodyLinks = await page.locator('#pagination a, .relatedPosts a').evaluateAll(els => els.map(e => e.getAttribute('href')))
    assert.ok(zhBodyLinks.every(h => !h.startsWith('/en/')))

    // 点击语言切换器直达英文译文
    await Promise.all([
      page.waitForURL(`${baseUrl}/en/article/shared/`),
      page.evaluate(() => document.querySelector('#nav .i18n-switcher a[hreflang="en"]').click())
    ])
    await page.waitForLoadState('networkidle')
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    assert.ok((await page.locator('h1.post-title').textContent()).includes('Hello World English'))
    const enBodyLinks = await page.locator('#pagination a, .relatedPosts a').evaluateAll(els => els.map(e => e.getAttribute('href')))
    assert.ok(enBodyLinks.length > 0 && enBodyLinks.every(h => h.startsWith('/en/')))

    // 4. 未翻译文章：missing_translation: home 时语言切换器跳转目标语言首页，且不输出无效 hreflang
    await page.goto(`${baseUrl}/article/only-zh/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('#nav .i18n-switcher a[hreflang="en"]').getAttribute('href'), '/en/')
    assert.equal(await page.locator('link[rel="alternate"][hreflang]').count(), 0)

    // 5. 自动克隆的英文总览页（/en/tags/、/en/categories/）与英文归档页（/en/archives/）均可正常访问
    for (const route of ['/en/archives/', '/en/tags/', '/en/categories/']) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' })
      assert.equal(await page.locator('html').getAttribute('lang'), 'en')
    }

    // 6. 日文首页开启 fallback_posts: true，展示默认语言回退徽标与 data-no-swup
    await page.goto(`${baseUrl}/ja/`, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('html').getAttribute('lang'), 'ja')
    assert.ok(await page.locator('.i18n-fallback-badge').count() >= 1)

    assert.deepEqual(failed404, [], `发现 404/错误响应: ${failed404.join(', ')}`)
    assert.deepEqual(errors, [], `发现浏览器错误: ${errors.join('; ')}`)
    console.log('i18n browser checks passed!')
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
