// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { escapeHTML } = require('hexo-util')
const {
  encryptPayload,
  evaluatePasswordStrength,
  normalizeCacheTtl,
  normalizeIterations,
  renderLockBox,
  resolveLabels
} = require('../common/encrypt')
const { BLOCK_END_PREFIX, BLOCK_START_PREFIX, pendingBlocks } = require('../tag/encrypt')

const BLOCK_REGEX = new RegExp(
  `${BLOCK_START_PREFIX}([a-f0-9]+)--\\>([\\s\\S]*?)${BLOCK_END_PREFIX}\\1--\\>`,
  'g'
)

const ENCRYPT_BOX_HTML_REGEX = /<div class="df-encrypt-box\b[\s\S]*?<script type="application\/json" class="df-encrypt-payload">[\s\S]*?<\/script><\/div>/g
const ENCRYPT_BOX_ESCAPED_REGEX = /&lt;div class=(?:&quot;|")df-encrypt-box\b[\s\S]*?&lt;script type=(?:&quot;|")application\/json(?:&quot;|") class=(?:&quot;|")df-encrypt-payload(?:&quot;|")&gt;[\s\S]*?&lt;\/script&gt;&lt;\/div&gt;/g
const FEED_SUMMARY_TAG_REGEX = /(<(?:description|summary)\b[^>]*>)([\s\S]*?)(<\/(?:description|summary)>)/g

const WEAK_PASSWORD_HINTS = {
  repeated: '单一重复字符',
  digits_only: '纯数字',
  too_short: '长度不足 12 位'
}

function warnWeakPassword (hexo, password, targetLabel) {
  const verdict = evaluatePasswordStrength(password)
  if (!verdict.weak || !verdict.reason) return
  const hint = WEAK_PASSWORD_HINTS[verdict.reason] || verdict.reason
  hexo?.log?.warn?.(`[encrypt] ${targetLabel} 使用了较弱口令（${hint}），离线暴力破解风险较高；如用于敏感内容，建议改用 12 位以上高熵随机口令。`)
}

function buildTocHtml (hexo, html, data) {
  const themeConfig = hexo?.theme?.config || {}
  const tocHelper = hexo?.extend?.helper?.get?.('toc')
  if (typeof tocHelper !== 'function') return ''
  const listNumber = typeof data.toc_number === 'boolean' ? data.toc_number : Boolean(themeConfig.toc?.number)
  try {
    return tocHelper.call(hexo, html, { list_number: listNumber }) || ''
  } catch {
    return ''
  }
}

function processEncryptedPost (data, hexo) {
  if (!data || typeof data.content !== 'string') return data
  const themeConfig = hexo?.theme?.config || {}
  const cfg = themeConfig.encrypt || {}
  const postKey = String(data.path || data.slug || data.source || data.title || 'post')

  // 1. 先处理正文中的局部 {% encrypt %} 块（此时公式、Shiki、懒加载和 nofollow 均已渲染完成）。
  let blockIndex = 0
  const renderedBlocks = new Map()
  if (data.content.includes(BLOCK_START_PREFIX)) {
    data.content = data.content.replace(BLOCK_REGEX, (_, token, innerHtml) => {
      const opts = pendingBlocks.get(token)
      pendingBlocks.delete(token)
      if (!opts || !opts.password) return innerHtml
      blockIndex++
      const blockId = `block-${blockIndex}`
      warnWeakPassword(hexo, opts.password, `${postKey}#${blockId}`)
      const blockIter = normalizeIterations(opts.kdf_iterations !== undefined ? opts.kdf_iterations : cfg.kdf_iterations)
      const envelope = encryptPayload({ v: 1, html: innerHtml }, {
        password: opts.password,
        scope: 'block',
        canonicalId: `${postKey}#${blockId}`,
        stableSalt: Boolean(cfg.stable_salt),
        iterations: blockIter
      })
      const labels = resolveLabels(hexo, {
        abstract: opts.abstract ?? cfg.abstract,
        message: opts.message ?? cfg.message,
        wrong_pass_message: opts.wrong_pass_message ?? cfg.wrong_pass_message
      }, data.lang)
      const cacheTtl = normalizeCacheTtl(opts.cache_ttl !== undefined ? opts.cache_ttl : cfg.cache_ttl)
      const lockButton = opts.lock_button !== undefined ? opts.lock_button : (cfg.lock_button !== false)
      data._hasEncryptBlock = true
      const boxHtml = renderLockBox({
        envelope,
        scope: 'block',
        blockId,
        cacheTtl,
        lockButton,
        labels
      })
      renderedBlocks.set(token, boxHtml)
      return boxHtml
    })
  }

  // Hexo 内置 excerpt 过滤器在优先级 10 先行切片；同步清理 excerpt（防明文泄露）与 more。
  if (typeof data.excerpt === 'string' && data.excerpt.includes(BLOCK_START_PREFIX)) {
    data.excerpt = data.excerpt.replace(BLOCK_REGEX, '')
  }
  if (typeof data.more === 'string' && data.more.includes(BLOCK_START_PREFIX)) {
    data.more = data.more.replace(BLOCK_REGEX, (_, token) => renderedBlocks.get(token) || '')
  }

  // 2. 处理整篇文章加密（Front matter 含 password，且未显式关闭 encrypt.enable === false）。
  const hasPassword = data.password !== undefined && data.password !== null && String(data.password).trim() !== ''
  if (!hasPassword || cfg.enable === false) return data

  const password = String(data.password)
  warnWeakPassword(hexo, password, postKey)
  const originHtml = data.content
  const tocHtml = buildTocHtml(hexo, originHtml, data)
  const postIter = normalizeIterations(data.kdf_iterations !== undefined ? data.kdf_iterations : cfg.kdf_iterations)

  const envelope = encryptPayload({ v: 1, html: originHtml, toc: tocHtml }, {
    password,
    scope: 'post',
    canonicalId: postKey,
    stableSalt: Boolean(cfg.stable_salt),
    iterations: postIter
  })

  const labels = resolveLabels(hexo, {
    abstract: data.abstract ?? cfg.abstract,
    message: data.message ?? cfg.message,
    wrong_pass_message: data.wrong_pass_message ?? cfg.wrong_pass_message
  }, data.lang)
  const cacheTtl = normalizeCacheTtl(data.cache_ttl !== undefined ? data.cache_ttl : cfg.cache_ttl)
  const lockButton = data.lock_button !== undefined ? Boolean(data.lock_button) : (cfg.lock_button !== false)

  // 仅在构建期内存保留原始 HTML 供字数统计使用，绝不输出到页面 HTML、摘要、Feed 或搜索索引。
  data._encrypt_origin = originHtml
  data.encrypt = true
  data.excerpt = ''
  data.more = ''
  if (cfg.noindex !== false && data.sitemap === undefined) {
    data.sitemap = false
  }
  data.content = renderLockBox({
    envelope,
    scope: 'post',
    blockId: 'post',
    cacheTtl,
    lockButton,
    labels
  })

  return data
}

function normalizeRoutePath (value) {
  let raw = String(value || '').trim()
  if (!raw) return ''
  try {
    if (/^https?:\/\//i.test(raw)) raw = new URL(raw).pathname
  } catch {}
  try {
    raw = decodeURI(raw)
  } catch {}
  return raw.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/(?:^|\/)index\.html$/i, '')
}

function readStream (stream) {
  if (!stream) return Promise.resolve('')
  if (typeof stream === 'string') return Promise.resolve(stream)
  if (Buffer.isBuffer(stream)) return Promise.resolve(stream.toString('utf8'))
  return new Promise((resolve, reject) => {
    const chunks = []
    stream.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    stream.on('error', reject)
  })
}

function sanitizeFeedXml (xml, hiddenPaths, blockPlaceholder) {
  if (typeof xml !== 'string' || !xml) return xml
  let out = xml

  const matchesHidden = url => {
    if (!hiddenPaths.size || !url) return false
    const norm = normalizeRoutePath(url)
    for (const target of hiddenPaths) {
      if (norm === target || norm.endsWith('/' + target)) return true
    }
    return false
  }

  if (hiddenPaths.size) {
    // RSS 2.0 <item>
    out = out.replace(/[ \t]*<item>[\s\S]*?<\/item>\r?\n?/g, item => {
      const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/) || item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/)
      return linkMatch && matchesHidden(linkMatch[1]) ? '' : item
    })
    // Atom <entry>
    out = out.replace(/[ \t]*<entry>[\s\S]*?<\/entry>\r?\n?/g, entry => {
      const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/) || entry.match(/<link\b[^>]*href="([^"]+)"/)
      return idMatch && matchesHidden(idMatch[1]) ? '' : entry
    })
  }

  // 剥离公开文章在订阅源中残余的局部加密锁盒与密文载荷，替换为简短占位提示。
  if (out.includes('df-encrypt-box')) {
    const noticeHtml = `<p><em>${escapeHTML(blockPlaceholder)}</em></p>`
    const noticeEscaped = escapeHTML(noticeHtml)
    out = out.replace(ENCRYPT_BOX_HTML_REGEX, noticeHtml)
    out = out.replace(ENCRYPT_BOX_ESCAPED_REGEX, noticeEscaped)

    // 兜底：若订阅插件通过 substring 截断正文（无 description/excerpt 时），清理残留的半截锁盒标签。
    if (out.includes('df-encrypt-box')) {
      out = out.replace(FEED_SUMMARY_TAG_REGEX, (full, open, inner, close) => {
        if (!inner.includes('df-encrypt-box')) return full
        const cdataMatch = inner.match(/^(\s*<!\[CDATA\[)([\s\S]*?)(\]\]>\s*)$/)
        if (cdataMatch) {
          const cleaned = cdataMatch[2].replace(/<div class="df-encrypt-box[\s\S]*/, noticeHtml)
          return `${open}${cdataMatch[1]}${cleaned}${cdataMatch[3]}${close}`
        }
        const cleaned = inner
          .replace(/&lt;div class=(?:&quot;|")df-encrypt-box[\s\S]*/, noticeEscaped)
          .replace(/<div class="df-encrypt-box[\s\S]*/, noticeHtml)
        return `${open}${cleaned}${close}`
      })
    }
  }

  return out
}

function collectFeedRoutes (hexo) {
  const configured = hexo?.config?.feed?.path
  const candidates = new Set(['atom.xml', 'rss2.xml', 'rss.xml'])
  if (typeof configured === 'string' && configured.trim()) {
    candidates.add(configured.trim().replace(/^\/+/, ''))
  } else if (Array.isArray(configured)) {
    for (const item of configured) {
      if (typeof item === 'string' && item.trim()) candidates.add(item.trim().replace(/^\/+/, ''))
    }
  }
  const routes = hexo?.route?.list?.() || []
  return routes.filter(r => candidates.has(String(r).replace(/^\/+/, '')))
}

async function sanitizeFeeds (hexo) {
  const cfg = hexo?.theme?.config?.encrypt || {}
  if (cfg.enable === false) return
  const feedRoutes = collectFeedRoutes(hexo)
  if (!feedRoutes.length) return

  const posts = hexo?.locals?.get?.('posts')
  const postList = typeof posts?.toArray === 'function' ? posts.toArray() : Array.from(posts || [])
  const hiddenPaths = new Set()
  if (cfg.noindex !== false) {
    for (const post of postList) {
      if (post?.encrypt === true && post.feed !== true) {
        const norm = normalizeRoutePath(post.path || post.permalink)
        if (norm) hiddenPaths.add(norm)
      }
    }
  }

  const labels = resolveLabels(hexo, { abstract: cfg.abstract })
  for (const routePath of feedRoutes) {
    const raw = await readStream(hexo.route.get(routePath))
    if (!raw) continue
    const cleaned = sanitizeFeedXml(raw, hiddenPaths, labels.abstract)
    if (cleaned !== raw) {
      hexo.route.set(routePath, cleaned)
    }
  }
}

if (typeof hexo !== 'undefined' && hexo?.extend?.filter) {
  // 优先级 100：确保在 excerpt (10)、post_lazyload (10)、nofollow (10) 与 math (20) 之后执行。
  hexo.extend.filter.register('after_post_render', data => processEncryptedPost(data, hexo), 100)
  // 优先级 20：在 feed 生成完毕后、内置 minify (99) 之前净化订阅源。
  hexo.extend.filter.register('after_generate', () => sanitizeFeeds(hexo), 20)
}

module.exports = {
  normalizeRoutePath,
  processEncryptedPost,
  sanitizeFeedXml,
  sanitizeFeeds
}
