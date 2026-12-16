// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const {
  encryptPayload,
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
  if (data.content.includes(BLOCK_START_PREFIX)) {
    data.content = data.content.replace(BLOCK_REGEX, (_, token, innerHtml) => {
      const opts = pendingBlocks.get(token)
      pendingBlocks.delete(token)
      if (!opts || !opts.password) return innerHtml
      blockIndex++
      const blockId = `block-${blockIndex}`
      const envelope = encryptPayload({ v: 1, html: innerHtml }, {
        password: opts.password,
        scope: 'block',
        canonicalId: `${postKey}#${blockId}`,
        stableSalt: Boolean(cfg.stable_salt),
        iterations: normalizeIterations(cfg.kdf_iterations)
      })
      const labels = resolveLabels(hexo, {
        abstract: opts.abstract ?? cfg.abstract,
        message: opts.message ?? cfg.message,
        wrong_pass_message: opts.wrong_pass_message ?? cfg.wrong_pass_message
      }, data.lang)
      const cacheTtl = normalizeCacheTtl(opts.cache_ttl !== undefined ? opts.cache_ttl : cfg.cache_ttl)
      const lockButton = opts.lock_button !== undefined ? opts.lock_button : (cfg.lock_button !== false)
      data._hasEncryptBlock = true
      return renderLockBox({
        envelope,
        scope: 'block',
        blockId,
        cacheTtl,
        lockButton,
        labels
      })
    })
  }

  // 2. 处理整篇文章加密（Front matter 含 password，且未显式关闭 encrypt.enable === false）。
  const hasPassword = data.password !== undefined && data.password !== null && String(data.password).trim() !== ''
  if (!hasPassword || cfg.enable === false) return data

  const password = String(data.password)
  const originHtml = data.content
  const tocHtml = buildTocHtml(hexo, originHtml, data)

  const envelope = encryptPayload({ v: 1, html: originHtml, toc: tocHtml }, {
    password,
    scope: 'post',
    canonicalId: postKey,
    stableSalt: Boolean(cfg.stable_salt),
    iterations: normalizeIterations(cfg.kdf_iterations)
  })

  const labels = resolveLabels(hexo, {
    abstract: data.abstract ?? cfg.abstract,
    message: data.message ?? cfg.message,
    wrong_pass_message: data.wrong_pass_message ?? cfg.wrong_pass_message
  }, data.lang)
  const cacheTtl = normalizeCacheTtl(data.cache_ttl !== undefined ? data.cache_ttl : cfg.cache_ttl)
  const lockButton = data.lock_button !== undefined ? Boolean(data.lock_button) : (cfg.lock_button !== false)

  // 仅在构建期内存保留原始 HTML 供字数统计使用，绝不输出到页面 HTML 或搜索索引。
  data._encrypt_origin = originHtml
  data.encrypt = true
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

if (typeof hexo !== 'undefined' && hexo?.extend?.filter) {
  // 优先级 100：确保在 post_lazyload (10)、nofollow (10) 与 math (20) 之后执行。
  hexo.extend.filter.register('after_post_render', data => processEncryptedPost(data, hexo), 100)
}

module.exports = {
  processEncryptedPost
}
