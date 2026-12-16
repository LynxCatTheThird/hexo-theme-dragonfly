// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { webcrypto } = require('node:crypto')
const {
  AAD_PREFIX,
  decryptPayloadNode,
  encryptPayload,
  normalizeCacheTtl,
  normalizeIterations,
  renderLockBox,
  resolveLabels
} = require('../scripts/common/encrypt')
const { renderEncryptTag } = require('../scripts/tag/encrypt')
const { processEncryptedPost } = require('../scripts/filters/encrypt')
const { collectSearchDocs, extractCleanText, isEncryptedPost } = require('../scripts/common/search-content')
const { truncateContent } = require('../scripts/common/postDesc')

async function decryptWithWebCrypto (envelope, password) {
  const fromBase64 = b64 => Uint8Array.from(Buffer.from(b64, 'base64'))
  const enc = new TextEncoder()
  const baseKey = await webcrypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  const aesKey = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromBase64(envelope.salt), iterations: envelope.iter, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  )
  const plainBuf = await webcrypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: enc.encode(`${AAD_PREFIX}${envelope.scope}`) },
    aesKey,
    fromBase64(envelope.ct)
  )
  return JSON.parse(new TextDecoder().decode(plainBuf))
}

test('Node PBKDF2-SHA256 + AES-256-GCM 密文可被浏览器标准 Web Crypto 原样解密并拒绝篡改', async () => {
  const payload = { v: 1, html: '<p>机密内容 🐉 $E=mc^2$</p>', toc: '<ol class="toc"><li><a href="#s1">节一</a></li></ol>' }
  const envelope = encryptPayload(payload, {
    password: 'correct-horse-battery-staple',
    scope: 'post',
    canonicalId: 'article/demo/',
    iterations: 10000
  })

  assert.equal(envelope.v, 1)
  assert.equal(envelope.scope, 'post')
  assert.equal(envelope.iter, 10000)

  assert.deepEqual(decryptPayloadNode(envelope, 'correct-horse-battery-staple'), payload)
  assert.deepEqual(await decryptWithWebCrypto(envelope, 'correct-horse-battery-staple'), payload)

  await assert.rejects(() => decryptWithWebCrypto(envelope, 'wrong-password'))

  // 篡改密文或 AAD 必须校验失败。
  const badCtBytes = Buffer.from(envelope.ct, 'base64')
  badCtBytes[0] ^= 0xff
  await assert.rejects(() => decryptWithWebCrypto({ ...envelope, ct: badCtBytes.toString('base64') }, 'correct-horse-battery-staple'))
  await assert.rejects(() => decryptWithWebCrypto({ ...envelope, scope: 'block' }, 'correct-horse-battery-staple'))
})

test('stable_salt 在同路径同内容下生成确定性盐值，关闭时每次随机', () => {
  const opts = { password: 'demo', scope: 'post', canonicalId: 'article/a/', iterations: 10000 }
  const r1 = encryptPayload({ v: 1, html: '<p>A</p>' }, { ...opts, stableSalt: false })
  const r2 = encryptPayload({ v: 1, html: '<p>A</p>' }, { ...opts, stableSalt: false })
  assert.notEqual(r1.salt, r2.salt)
  assert.notEqual(r1.iv, r2.iv)

  const s1 = encryptPayload({ v: 1, html: '<p>A</p>' }, { ...opts, stableSalt: true })
  const s2 = encryptPayload({ v: 1, html: '<p>A</p>' }, { ...opts, stableSalt: true })
  const s3 = encryptPayload({ v: 1, html: '<p>B</p>' }, { ...opts, stableSalt: true })
  assert.equal(s1.salt, s2.salt)
  assert.equal(s1.iv, s2.iv)
  assert.equal(s1.ct, s2.ct)
  assert.notEqual(s1.salt, s3.salt)
})

test('cache_ttl 与 kdf_iterations 参数规范化符合约定', () => {
  assert.equal(normalizeCacheTtl(undefined), 0)
  assert.equal(normalizeCacheTtl(false), 0)
  assert.equal(normalizeCacheTtl(0), 0)
  assert.equal(normalizeCacheTtl('0'), 0)
  assert.equal(normalizeCacheTtl('off'), 0)
  assert.equal(normalizeCacheTtl('session'), 'session')
  assert.equal(normalizeCacheTtl(' SESSION '), 'session')
  assert.equal(normalizeCacheTtl(30), 30)
  assert.equal(normalizeCacheTtl('1440'), 1440)
  assert.equal(normalizeCacheTtl(-10), 0)

  assert.equal(normalizeIterations(undefined), 600000)
  assert.equal(normalizeIterations(500), 600000)
  assert.equal(normalizeIterations(120000), 120000)
})

test('整篇加密将目录一并封装进密文，不向页面 HTML、搜索索引或摘要泄露明文', async () => {
  const mockHexo = {
    config: { language: 'zh-CN', root: '/' },
    theme: {
      config: {
        toc: { number: true },
        encrypt: { enable: true, cache_ttl: 60, lock_button: true, kdf_iterations: 10000 }
      }
    },
    extend: {
      helper: {
        get: name => name === 'toc' ? () => '<ol class="toc"><li class="toc-item"><a class="toc-link" href="#secret-heading">绝密章节</a></li></ol>' : null
      }
    }
  }

  const post = {
    title: '绝密日记',
    path: 'article/secret-diary/',
    password: 'my-secret-password',
    content: '<h2 id="secret-heading">绝密章节</h2><p>只有输入密码才能看到的私密正文</p>'
  }

  processEncryptedPost(post, mockHexo)
  assert.equal(post.encrypt, true)
  assert.ok(post._encrypt_origin.includes('私密正文'))
  assert.ok(!post.content.includes('绝密章节'), 'Heading must not leak in encrypted HTML')
  assert.ok(!post.content.includes('私密正文'), 'Body must not leak in encrypted HTML')
  assert.equal(isEncryptedPost(post), true)
  assert.equal(truncateContent(post.content, 200, post.encrypt), '')

  const payloadMatch = post.content.match(/<script type="application\/json" class="df-encrypt-payload">([\s\S]*?)<\/script>/)
  assert.ok(payloadMatch, 'Payload script must exist')
  const envelope = JSON.parse(payloadMatch[1])
  assert.equal(envelope.ttl, 60)
  assert.equal(envelope.lock_button, true)
  const decrypted = await decryptWithWebCrypto(envelope, 'my-secret-password')
  assert.ok(decrypted.html.includes('私密正文'))
  assert.ok(decrypted.toc.includes('绝密章节'))

  const [doc] = collectSearchDocs({ posts: [post], pages: [] }, 'post', mockHexo)
  assert.equal(doc.encrypted, true)
  assert.equal(doc.html, '')
})

test('局部 {% encrypt %} 块在两阶段渲染后加密，仅排除加密块且保留同篇公开段落可搜索', async () => {
  const mockHexo = {
    config: { language: 'zh-CN', root: '/' },
    theme: {
      config: {
        encrypt: { enable: true, kdf_iterations: 10000 }
      }
    },
    render: {
      renderSync: ({ text }) => `<p>${text.trim()}</p>`
    }
  }

  const placeholder = renderEncryptTag(['password:block-pass', 'message:请输入区块口令', 'cache_ttl:session'], '这里是被局部加密的私有答案', mockHexo)
  const post = {
    title: '含局部加密块的公开文章',
    path: 'article/mixed-post/',
    content: `<h2 id="pub">公开导语</h2><p>这段公开说明应该出现在搜索索引与摘要里。</p>${placeholder}<p>公开结尾。</p>`
  }

  processEncryptedPost(post, mockHexo)
  assert.equal(post.encrypt, undefined)
  assert.equal(post._hasEncryptBlock, true)
  assert.equal(isEncryptedPost(post), false)
  assert.ok(post.content.includes('公开导语'))
  assert.ok(!post.content.includes('私有答案'), 'Encrypted block plaintext must not appear in HTML')
  assert.ok(post.content.includes('请输入区块口令'))

  const payloadMatch = post.content.match(/<script type="application\/json" class="df-encrypt-payload">([\s\S]*?)<\/script>/)
  assert.ok(payloadMatch)
  const envelope = JSON.parse(payloadMatch[1])
  assert.equal(envelope.scope, 'block')
  assert.equal(envelope.ttl, 'session')
  const decrypted = await decryptWithWebCrypto(envelope, 'block-pass')
  assert.ok(decrypted.html.includes('私有答案'))

  // 搜索提取和首页摘要必须剥离局部加密锁盒文案，只保留公开段落。
  const cleaned = extractCleanText(post.content)
  assert.ok(cleaned.content.includes('公开说明'))
  assert.ok(cleaned.content.includes('公开结尾'))
  assert.ok(!cleaned.content.includes('请输入区块口令'))
  assert.ok(!cleaned.content.includes('私有答案'))

  const excerpt = truncateContent(post.content, 200, false)
  assert.ok(excerpt.includes('公开说明'))
  assert.ok(!excerpt.includes('请输入区块口令'))
})

test('renderLockBox 转义脚本注入字符并尊重自定义文案覆盖', () => {
  const envelope = encryptPayload({ v: 1, html: '<p>ok</p>' }, { password: 'p', scope: 'post', iterations: 10000 })
  const html = renderLockBox({
    envelope,
    scope: 'post',
    blockId: 'post',
    labels: resolveLabels({}, { abstract: '</script><img onerror=1>', message: 'Hint & <tag>' })
  })
  assert.ok(!html.includes('</script><img'))
  assert.ok(html.includes('&lt;&#x2F;script&gt;&lt;img onerror&#x3D;1&gt;'))
  assert.ok(html.includes('Hint &amp; &lt;tag&gt;'))
})
