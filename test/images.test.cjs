// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { rewriteImages, probeImageDimensions, parseImageBuffer } = require('../scripts/common/images')

test('native images preserve dimensions, author hints, srcset and subpath URLs', () => {
  const html = '<picture><source srcset="/a.svg 1x, /b.svg 2x"><img src="/a.svg" srcset="/a.svg 1x, /b.svg 2x" sizes="80px" width="80" height="40" alt="a > b"></picture><img src="relative.svg" loading="eager" decoding="sync"><img src="/blog/c.svg" fetchpriority="high">'
  const result = rewriteImages(html, { root: '/blog/' })
  assert.match(result, /src="\/blog\/a.svg"/)
  assert.match(result, /srcset="\/blog\/a.svg 1x, \/blog\/b.svg 2x"/)
  assert.ok(result.includes('sizes="80px" width="80" height="40" alt="a > b"'))
  assert.ok(result.includes('src="relative.svg" loading="eager" decoding="sync"'))
  assert.ok(!result.includes('/blog/blog/'))
  assert.ok(result.includes('loading="lazy"'))
  assert.ok(result.includes('fetchpriority="high" loading="eager"'))
  assert.equal(rewriteImages(result, { root: '/blog/' }), result)
})
test('script literals, code, templates, galleries and data URLs stay intact', () => {
  const literal = '<script>const images = "<img src=\'/a.svg\'><img src=\'/b.svg\'>"</script><pre><code><img src="/c.svg"></code></pre><template><img src="/d.svg"></template><div class="gallery-container"><img src="/e.svg"></div>'
  assert.equal(rewriteImages(literal, { root: '/blog/' }), literal)
  const data = 'data:image/png;base64,/abcdef'
  const result = rewriteImages(`<img src="${data}" srcset="${data} 1x, /a.svg 2x">`, { root: '/blog/' })
  assert.ok(result.includes(`src="${data}"`))
  assert.ok(result.includes(`srcset="${data} 1x, /blog/a.svg 2x"`))
})
test('no-lazyload keeps eager loading and native mode never emits data-lazy-src', () => {
  const result = rewriteImages('<img alt="use src=foo" src="/a.svg" srcset="/a.svg 1x, /b.svg 2x" width=80><img class="no-lazyload" src="/b.svg">', { root: '/blog/' })
  assert.ok(result.includes('alt="use src=foo"'))
  assert.ok(result.includes('src="/blog/a.svg"'))
  assert.ok(result.includes('loading="lazy"'))
  assert.ok(!result.includes('data-lazy-src'))
  assert.ok(result.includes('src="/blog/b.svg" loading="eager"'))
})

test('本地图片自动补全 width/height 防 CLS，支持 PNG/GIF/WebP/JPEG/SVG 并拒绝路径穿越', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'df-img-'))
  try {
    // 1. 构造最小合法 PNG 头（320x180）
    const png = Buffer.alloc(24)
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).copy(png, 0)
    png.write('IHDR', 12, 'ascii')
    png.writeUInt32BE(320, 16)
    png.writeUInt32BE(180, 20)
    fs.writeFileSync(path.join(dir, 'sample.png'), png)

    // 2. 构造最小合法 GIF 头（120x90）
    const gif = Buffer.alloc(10)
    gif.write('GIF89a', 0, 'ascii')
    gif.writeUInt16LE(120, 6)
    gif.writeUInt16LE(90, 8)
    assert.deepEqual(parseImageBuffer(gif), { width: 120, height: 90 })

    // 3. 构造最小合法 WebP VP8X 头（640x480）
    const webp = Buffer.alloc(30)
    webp.write('RIFF', 0, 'ascii')
    webp.write('WEBP', 8, 'ascii')
    webp.write('VP8X', 12, 'ascii')
    const w = 640 - 1
    const h = 480 - 1
    webp[24] = w & 0xFF; webp[25] = (w >> 8) & 0xFF; webp[26] = (w >> 16) & 0xFF
    webp[27] = h & 0xFF; webp[28] = (h >> 8) & 0xFF; webp[29] = (h >> 16) & 0xFF
    assert.deepEqual(parseImageBuffer(webp), { width: 640, height: 480 })

    // 4. 构造最小合法 JPEG SOF0 头（800x600）
    const jpeg = Buffer.from([
      0xFF, 0xD8,
      0xFF, 0xC0, 0x00, 0x0B, 0x08,
      0x02, 0x58, // height = 600
      0x03, 0x20, // width = 800
      0x03, 0x01, 0x11, 0x00
    ])
    assert.deepEqual(parseImageBuffer(jpeg), { width: 800, height: 600 })

    // 5. 构造 SVG（仅 viewBox）
    fs.writeFileSync(path.join(dir, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48"></svg>')
    assert.deepEqual(probeImageDimensions(path.join(dir, 'icon.svg')), { width: 64, height: 48 })

    const html = [
      '<img src="/sample.png" alt="local">',
      '<img src="/icon.svg" alt="svg">',
      '<img src="/sample.png" width="100" alt="manual">',
      '<img src="https://example.com/sample.png" alt="remote">',
      '<img src="/../etc/passwd" alt="escape">'
    ].join('')
    const out = rewriteImages(html, { root: '/blog/', assetRoots: [dir] })
    assert.ok(out.includes('src="/blog/sample.png" alt="local" width="320" height="180" loading="lazy" decoding="async"'))
    assert.ok(out.includes('src="/blog/icon.svg" alt="svg" width="64" height="48" loading="lazy" decoding="async"'))
    assert.ok(out.includes('src="/blog/sample.png" width="100" alt="manual" loading="lazy" decoding="async"'), '作者手写单边尺寸时不应硬塞原始高宽')
    assert.ok(out.includes('src="https://example.com/sample.png" alt="remote" loading="lazy" decoding="async"'))
    assert.ok(!out.includes('passwd" alt="escape" width='))
    assert.equal(rewriteImages(out, { root: '/blog/', assetRoots: [dir] }), out, '重复执行必须幂等')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
