// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { webcrypto } = require('node:crypto')
const { Readable } = require('node:stream')
const path = require('node:path')
const pug = require('pug')
const {
  AAD_PREFIX,
  decryptPayloadNode,
  encryptPayload,
  evaluatePasswordStrength,
  normalizeCacheTtl,
  normalizeIterations,
  renderLockBox,
  resolveLabels
} = require('../scripts/common/encrypt')
const { renderEncryptTag } = require('../scripts/tag/encrypt')
const { processEncryptedPost, sanitizeFeedXml, sanitizeFeeds } = require('../scripts/filters/encrypt')
const { applyHiddenPosts, generateHiddenPosts, isHiddenPost } = require('../scripts/filters/hidden')
const { collectSearchDocs, extractCleanText, isEncryptedPost } = require('../scripts/common/search-content')
const { truncateContent } = require('../scripts/common/postDesc')
const fs = require('node:fs')
const vm = require('node:vm')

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

  const [docDefault] = collectSearchDocs({ posts: [post], pages: [] }, 'post', mockHexo)
  assert.equal(docDefault, undefined, 'Default noindex: true must omit whole-post encrypted articles from search index')

  const [docOptIn] = collectSearchDocs({ posts: [{ ...post, indexing: true }], pages: [] }, 'post', mockHexo)
  assert.equal(docOptIn.encrypted, true)
  assert.equal(docOptIn.html, '')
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

test('加密文章彻底封死 excerpt/more 明文泄露、Sitemap、RSS/Atom、链接预览与 JSON-LD', async () => {
  const mockHexo = {
    config: { language: 'zh-CN', root: '/', feed: { path: ['atom.xml', 'rss2.xml'] } },
    theme: {
      config: {
        toc: { number: true },
        encrypt: { enable: true, noindex: true, kdf_iterations: 10000 }
      }
    },
    render: {
      renderSync: ({ text }) => `<p>${text.trim()}</p>`
    }
  }

  // 1. 整篇加密：清空 excerpt/more，自动设置 sitemap = false。
  const wholePost = {
    title: '涉密日记',
    path: 'article/private-1/',
    password: 'strong-pass-1',
    content: '<p>摘要之前的绝密明文</p><a id="more"></a><p>更多绝密正文</p>',
    excerpt: '<p>摘要之前的绝密明文</p>',
    more: '<p>更多绝密正文</p>'
  }
  processEncryptedPost(wholePost, mockHexo)
  assert.equal(wholePost.encrypt, true)
  assert.equal(wholePost.excerpt, '', 'Whole-post encrypted excerpt must be cleared')
  assert.equal(wholePost.more, '', 'Whole-post encrypted more must be cleared')
  assert.equal(wholePost.sitemap, false, 'Whole-post encrypted article must set sitemap=false by default')

  // 2. 局部 {% encrypt %} 块出现在 <!-- more --> 之前时，excerpt 绝不能保留明文。
  const marker = renderEncryptTag(['password:blk-pass'], '局部秘密文字', mockHexo)
  const mixedPost = {
    title: '公开含局部加密',
    path: 'article/mixed-1/',
    content: `<p>公开导语</p>${marker}<a id="more"></a><p>公开后续</p>`,
    excerpt: `<p>公开导语</p>${marker}`,
    more: '<p>公开后续</p>'
  }
  processEncryptedPost(mixedPost, mockHexo)
  assert.ok(!mixedPost.excerpt.includes('局部秘密文字'), 'Local encrypt plaintext must be stripped from excerpt')
  assert.ok(!mixedPost.excerpt.includes('df-encrypt-block'), 'Block markers must not remain in excerpt')
  assert.ok(mixedPost.excerpt.includes('公开导语'))

  // 3. RSS2 & Atom 订阅源：剔除整篇加密条目，并替换公开文章里的局部密文锁盒。
  const rssXml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>涉密日记</title>
      <link>https://blog.test/article/private-1/</link>
      <content:encoded><![CDATA[${wholePost.content}]]></content:encoded>
    </item>
    <item>
      <title>公开含局部加密</title>
      <link>https://blog.test/article/mixed-1/</link>
      <content:encoded><![CDATA[${mixedPost.content}]]></content:encoded>
    </item>
  </channel></rss>`
  const atomXml = `<?xml version="1.0"?><feed>
    <entry>
      <title>涉密日记</title>
      <id>https://blog.test/article/private-1/</id>
      <link href="https://blog.test/article/private-1/"/>
      <content><![CDATA[${wholePost.content}]]></content>
    </entry>
    <entry>
      <title>公开含局部加密</title>
      <id>https://blog.test/article/mixed-1/</id>
      <link href="https://blog.test/article/mixed-1/"/>
      <content><![CDATA[${mixedPost.content}]]></content>
    </entry>
  </feed>`

  const routeMap = new Map([['rss2.xml', rssXml], ['atom.xml', atomXml]])
  const feedHexo = {
    ...mockHexo,
    locals: { get: name => name === 'posts' ? [wholePost, mixedPost] : [] },
    route: {
      list: () => [...routeMap.keys()],
      get: k => Readable.from([routeMap.get(k)]),
      set: (k, v) => routeMap.set(k, v)
    }
  }
  await sanitizeFeeds(feedHexo)

  for (const feedName of ['rss2.xml', 'atom.xml']) {
    const out = routeMap.get(feedName)
    assert.ok(!out.includes('private-1'), `${feedName} must remove whole-post encrypted entry`)
    assert.ok(out.includes('mixed-1'), `${feedName} must keep public mixed post`)
    assert.ok(!out.includes('df-encrypt-payload'), `${feedName} must strip ciphertext payload from local blocks`)
    assert.ok(!out.includes('局部秘密文字'), `${feedName} must not leak local block plaintext`)
  }

  // 4. Open_Graph 链接预览与 JSON-LD：不泄露锁盒文案、剥离 article:tag、跳过 BlogPosting。
  const ogTemplate = path.resolve(__dirname, '../layout/includes/head/Open_Graph.pug')
  const ogRendered = pug.renderFile(ogTemplate, {
    theme: {
      seo: { open_graph: { enable: true, option: {} } },
      avatar: { img: '/img/avatar.png' },
      encrypt: { abstract: '本文已受密码保护', noindex: true }
    },
    config: { description: '站点简介' },
    globalPageType: 'post',
    page: { encrypt: true, content: wholePost.content, excerpt: '', tags: [{ name: '私密标签' }] },
    full_url_for: v => 'https://blog.test' + v,
    truncate: s => s,
    _p: k => k,
    open_graph: opts => `<meta name="description" content="${opts.description}"><meta property="og:description" content="${opts.description}"><meta property="article:tag" content="私密标签">`
  })
  assert.ok(ogRendered.includes('本文已受密码保护'))
  assert.ok(!ogRendered.includes('df-encrypt-payload'))
  assert.ok(!ogRendered.includes('article:tag'), 'Encrypted noindex page must strip article:tag from Open Graph')

  const sdTemplate = path.resolve(__dirname, '../layout/includes/head/structured_data.pug')
  const sdRendered = pug.renderFile(sdTemplate, {
    theme: {
      seo: { structured_data: { enable: true } },
      avatar: { img: '' },
      post: { copyright: {} },
      encrypt: { noindex: true }
    },
    config: { title: 'Blog', url: 'https://blog.test', author: 'Lynx' },
    page: { layout: 'post', encrypt: true, title: '涉密日记', permalink: 'https://blog.test/article/private-1/', date: new Date() },
    is_home: () => false,
    full_url_for: v => v,
    url_for: v => v
  })
  assert.equal(sdRendered.trim(), '', 'Encrypted noindex page must skip BlogPosting JSON-LD')

  // 5. 订阅源兜底：XML 转义（含字面双引号）以及无 description 时被 substring 截断的半截锁盒。
  const truncatedRss = `<rss><channel><item><title>T</title><link>https://blog.test/article/mixed-1/</link><description>&lt;p&gt;导语&lt;/p&gt;&lt;div class="df-encrypt-box" data-encrypt-scope="block" data-encrypt-id="block-1"&gt;&lt;div class="df-en</description><content:encoded>&lt;p&gt;导语&lt;/p&gt;${mixedPost.content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</content:encoded></item></channel></rss>`
  const cleanedTruncated = sanitizeFeedXml(truncatedRss, new Set(), '受保护内容')
  assert.ok(!cleanedTruncated.includes('df-encrypt-box'), 'Truncated and escaped lockbox fragments must be stripped from feed')
  assert.ok(!cleanedTruncated.includes('df-encrypt-payload'), 'Escaped ciphertext payload with literal quotes must be stripped from feed')
  assert.ok(cleanedTruncated.includes('导语'))
  assert.ok(cleanedTruncated.includes('受保护内容'))

  // 6. Open_Graph 对含局部加密块且未填 description 的公开文章不泄露锁盒文案。
  const ogMixed = pug.renderFile(ogTemplate, {
    theme: {
      seo: { open_graph: { enable: true, option: {} } },
      avatar: { img: '/img/avatar.png' },
      encrypt: { abstract: '本文已受密码保护', noindex: true }
    },
    config: { description: '站点简介' },
    globalPageType: 'post',
    page: { _hasEncryptBlock: true, content: mixedPost.content, excerpt: '', tags: [] },
    full_url_for: v => 'https://blog.test' + v,
    truncate: (s, len) => truncateContent(s, len, false),
    _p: k => k,
    open_graph: opts => `<meta name="description" content="${opts.description}">`
  })
  assert.ok(ogMixed.includes('公开导语'))
  assert.ok(!ogMixed.includes('df-encrypt'))
  assert.ok(!ogMixed.includes('局部秘密文字'))

  // 7. related_posts 在 noindex: true 时不得跨篇推荐加密文章；关闭 noindex 时恢复推荐。
  const loadRelatedHelper = noindex => {
    let helperFn
    const fakeHexo = {
      config: { date_format: 'YYYY-MM-DD' },
      theme: {
        config: {
          encrypt: { noindex },
          home: { excerpt: { method: 2, length: 100 } },
          post: { related: { limit: 6, date_type: 'created' } },
          notice: { ai: { enable: false } }
        }
      },
      extend: { helper: { register: (_, fn) => { helperFn = fn } } }
    }
    const helperPath = path.resolve(__dirname, '../scripts/helpers/related_post.js')
    vm.runInNewContext(fs.readFileSync(helperPath, 'utf8'), {
      hexo: fakeHexo,
      require: req => require(req.startsWith('.') ? path.resolve(path.dirname(helperPath), req) : req),
      module: { exports: {} }
    })
    return { helperFn, theme: fakeHexo.theme.config }
  }
  const sharedPublic = { title: '公开文章', path: 'article/pub/', date: new Date(), updated: new Date(), content: '<p>公开</p>' }
  const sharedSecret = { title: '绝密文章', path: 'article/sec/', encrypt: true, date: new Date(), updated: new Date(), content: wholePost.content }
  const currentPost = { path: 'article/cur/', tags: [{ name: '随笔', posts: [sharedPublic, sharedSecret] }] }
  const ctxBase = { escape_html: s => s, url_for: s => '/' + s, date: () => '2026-01-01', _p: () => '相关推荐' }

  const hHide = loadRelatedHelper(true)
  const htmlHide = hHide.helperFn.call({ ...ctxBase, theme: hHide.theme }, currentPost)
  assert.ok(htmlHide.includes('公开文章'))
  assert.ok(!htmlHide.includes('绝密文章'), 'related_posts must skip encrypted posts when noindex is true')

  const hShow = loadRelatedHelper(false)
  const htmlShow = hShow.helperFn.call({ ...ctxBase, theme: hShow.theme }, currentPost)
  assert.ok(htmlShow.includes('绝密文章'), 'related_posts should include encrypted posts when noindex is false')
})

test('弱口令告警不泄露明文口令，且支持单篇与局部块独立覆盖 kdf_iterations', () => {
  assert.deepEqual(evaluatePasswordStrength(''), { weak: true, reason: 'empty' })
  assert.deepEqual(evaluatePasswordStrength('aaaaaaaaaaaa'), { weak: true, reason: 'repeated' })
  assert.deepEqual(evaluatePasswordStrength('1145141919810'), { weak: true, reason: 'digits_only' })
  assert.deepEqual(evaluatePasswordStrength('short123'), { weak: true, reason: 'too_short' })
  assert.deepEqual(evaluatePasswordStrength('correct-horse-battery-staple'), { weak: false, reason: '' })

  const warnings = []
  const mockHexo = {
    config: { language: 'zh-CN', root: '/' },
    log: { warn: msg => warnings.push(msg) },
    theme: { config: { encrypt: { enable: true, kdf_iterations: 20000 } } },
    render: { renderSync: ({ text }) => `<p>${text.trim()}</p>` }
  }

  const blockPlaceholder = renderEncryptTag(['password:123456', 'kdf_iterations:35000'], '局部内容', mockHexo)
  const post = {
    title: '高敏测试',
    path: 'article/high-sec/',
    password: 'super-strong-passphrase-2026',
    kdf_iterations: 45000,
    content: `<p>正文</p>${blockPlaceholder}`
  }
  processEncryptedPost(post, mockHexo)

  assert.equal(warnings.length, 1, 'Only weak local block password should warn')
  assert.ok(warnings[0].includes('article/high-sec/#block-1'))
  assert.ok(!warnings[0].includes('123456'), 'Warning must never print the password itself')

  const postEnv = JSON.parse(post.content.match(/<script type="application\/json" class="df-encrypt-payload">([\s\S]*?)<\/script>/)[1])
  assert.equal(postEnv.iter, 45000, 'Per-post kdf_iterations override must take effect')
  const decryptedPost = decryptPayloadNode(postEnv, 'super-strong-passphrase-2026')
  const blockEnv = JSON.parse(decryptedPost.html.match(/<script type="application\/json" class="df-encrypt-payload">([\s\S]*?)<\/script>/)[1])
  assert.equal(blockEnv.iter, 35000, 'Per-block kdf_iterations override must take effect')
})

test('隐身文章 hidden 与 encrypt.unlisted 过滤列表与分类标签计数，保留直链路由并支持热重载恢复', () => {
  assert.equal(isHiddenPost({ hidden: true }, { encrypt: { unlisted: false } }), true)
  assert.equal(isHiddenPost({ hidden: false, encrypt: true }, { encrypt: { unlisted: true } }), false)
  assert.equal(isHiddenPost({ encrypt: true }, { encrypt: { unlisted: true } }), true)
  assert.equal(isHiddenPost({ encrypt: true }, { encrypt: { unlisted: false } }), false)

  class FakeQuery {
    constructor (data) { this.data = data }
    get length () { return this.data.length }
    forEach (fn) { this.data.forEach(fn) }
    toArray () { return this.data.slice() }
  }

  const pubPost = { _id: '1', path: 'article/pub/', layout: 'post', title: '公开', content: '<p>pub</p>' }
  const secPost = { _id: '2', path: 'article/sec/', layout: 'post', title: '加密隐身', encrypt: true, content: '<p>sec</p>' }
  const unlistedPub = { _id: '3', path: 'article/unlisted/', layout: 'post', title: '普通隐身', hidden: true, content: '<p>u</p>' }
  const allPosts = [pubPost, secPost, unlistedPub]

  const localsMap = new Map()
  const getters = {}
  const makeTaxonomy = (name, postIds) => ({
    name,
    get posts () {
      const current = localsMap.get('posts') || getters.posts()
      return new FakeQuery(current.data.filter(p => postIds.includes(p._id)))
    },
    get length () { return postIds.length }
  })

  const catShared = makeTaxonomy('随感', ['1', '2'])
  const catSecretOnly = makeTaxonomy('仅隐身', ['2', '3'])
  const tagShared = makeTaxonomy('日常', ['1', '3'])
  const tagSecretOnly = makeTaxonomy('私有标签', ['2'])

  getters.posts = () => new FakeQuery(allPosts)
  getters.categories = () => new FakeQuery([catShared, catSecretOnly])
  getters.tags = () => new FakeQuery([tagShared, tagSecretOnly])

  const fakeHexo = {
    theme: { config: { encrypt: { unlisted: true } } },
    locals: {
      getters,
      set (key, fn) { getters[key] = fn; localsMap.delete(key) },
      get (key) {
        if (!localsMap.has(key) && typeof getters[key] === 'function') localsMap.set(key, getters[key]())
        return localsMap.get(key)
      }
    }
  }

  applyHiddenPosts(fakeHexo)
  const visiblePosts = fakeHexo.locals.get('posts')
  const hiddenPosts = fakeHexo.locals.get('hidden_posts')
  const visibleCats = fakeHexo.locals.get('categories')
  const visibleTags = fakeHexo.locals.get('tags')

  assert.deepEqual(visiblePosts.toArray().map(p => p._id), ['1'])
  assert.deepEqual(hiddenPosts.map(p => p._id), ['2', '3'])
  assert.equal(secPost._hidden, true)
  assert.equal(secPost.sitemap, false)
  assert.equal(unlistedPub._hidden, true)
  assert.equal(unlistedPub.sitemap, false)

  // 分类/标签自动移除零可见文章项，并精确校正共享分类/标签的 .length。
  assert.deepEqual(visibleCats.toArray().map(c => [c.name, c.length]), [['随感', 1]])
  assert.deepEqual(visibleTags.toArray().map(t => [t.name, t.length]), [['日常', 1]])

  // 直链生成器为隐身文章输出独立页面且清空 prev/next。
  const routes = generateHiddenPosts({ hidden_posts: hiddenPosts })
  assert.equal(routes.length, 2)
  assert.equal(routes[0].path, 'article/sec/')
  assert.equal(routes[0].data.prev, undefined)
  assert.equal(routes[0].data.next, undefined)
  assert.equal(routes[0].data.__post, true)

  // 模拟 hexo server 热重载取消隐身后，原始列表与分类计数完整恢复。
  unlistedPub.hidden = false
  fakeHexo.theme.config.encrypt.unlisted = false
  applyHiddenPosts(fakeHexo)
  assert.equal(fakeHexo.locals.get('posts').length, 3)
  assert.equal(fakeHexo.locals.get('categories').length, 2)
  assert.equal(fakeHexo.locals.get('hidden_posts').length, 0)
  assert.equal(secPost._hidden, undefined)
})
