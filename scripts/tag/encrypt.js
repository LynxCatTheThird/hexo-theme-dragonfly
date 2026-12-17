// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
/**
 * 局部内容加密标签：
 * {% encrypt <password> [提示文案] %}
 * ...Markdown 正文...
 * {% endencrypt %}
 *
 * 或使用命名参数：
 * {% encrypt password:123456 message:"输入密码查看" abstract:"机密片段" cache_ttl:session %}
 */
'use strict'

const crypto = require('node:crypto')

const pendingBlocks = new Map()
const BLOCK_START_PREFIX = '<!--df-encrypt-block:START:'
const BLOCK_END_PREFIX = '<!--df-encrypt-block:END:'

function parseEncryptArgs (args) {
  const result = {
    password: '',
    abstract: null,
    message: null,
    wrong_pass_message: null,
    cache_ttl: undefined,
    lock_button: undefined,
    kdf_iterations: undefined
  }
  const positional = []
  for (const raw of args || []) {
    const token = String(raw || '').trim()
    if (!token) continue
    const kv = token.match(/^(password|abstract|message|wrong_pass_message|cache_ttl|lock_button|kdf_iterations):([\s\S]*)$/)
    if (kv) {
      const [, key, rawVal] = kv
      const val = rawVal.replace(/^(['"])([\s\S]*)\1$/, '$2')
      if (key === 'lock_button') result[key] = val !== 'false' && val !== '0'
      else result[key] = val
    } else {
      positional.push(token)
    }
  }
  if (!result.password && positional.length) {
    result.password = positional.shift()
  }
  if (!result.message && positional.length) {
    result.message = positional.join(' ')
  }
  return result
}

function renderEncryptTag (args, content, hexo) {
  if (hexo?.theme?.config?.encrypt?.enable === false) {
    return hexo.render.renderSync({ text: content, engine: 'markdown' })
  }
  const opts = parseEncryptArgs(args)
  if (!opts.password) {
    hexo.log?.warn?.('[encrypt] {% encrypt %} 缺少密码参数，已跳过加密。')
    return hexo.render.renderSync({ text: content, engine: 'markdown' })
  }
  const token = crypto.randomBytes(12).toString('hex')
  pendingBlocks.set(token, opts)
  const rendered = hexo.render.renderSync({ text: content, engine: 'markdown' })
  return `${BLOCK_START_PREFIX}${token}-->${rendered}${BLOCK_END_PREFIX}${token}-->`
}

function registerEncryptTag (hexo) {
  hexo.extend.tag.register('encrypt', (args, content) => renderEncryptTag(args, content, hexo), { ends: true })
}

if (typeof hexo !== 'undefined' && hexo?.extend?.tag) {
  registerEncryptTag(hexo)
}

module.exports = {
  BLOCK_END_PREFIX,
  BLOCK_START_PREFIX,
  parseEncryptArgs,
  pendingBlocks,
  registerEncryptTag,
  renderEncryptTag
}
