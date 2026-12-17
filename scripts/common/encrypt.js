// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const crypto = require('node:crypto')
const { escapeHTML } = require('hexo-util')

const PROTOCOL_VERSION = 1
const DEFAULT_ITERATIONS = 600000
const SALT_BYTES = 16
const IV_BYTES = 12
const KEY_BYTES = 32
const AAD_PREFIX = 'dragonfly-encrypt-v1:'

function normalizeCacheTtl (value) {
  if (value === undefined || value === null || value === false || value === '' || value === 0 || value === '0') {
    return 0
  }
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase()
    if (trimmed === 'session') return 'session'
    if (trimmed === 'false' || trimmed === 'none' || trimmed === 'off' || trimmed === '0') return 0
    const parsed = Number(trimmed)
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed)
    return 0
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value)
  }
  return 0
}

function normalizeIterations (value) {
  const n = Number(value)
  if (Number.isFinite(n) && n >= 10000) return Math.round(n)
  return DEFAULT_ITERATIONS
}

function evaluatePasswordStrength (password) {
  const secret = String(password ?? '')
  if (!secret) return { weak: true, reason: 'empty' }
  if (/^(.)\1+$/.test(secret)) return { weak: true, reason: 'repeated' }
  if (/^\d+$/.test(secret)) return { weak: true, reason: 'digits_only' }
  if (secret.length < 12) return { weak: true, reason: 'too_short' }
  return { weak: false, reason: '' }
}

function deriveSaltAndIv ({ password, canonicalId, plaintextBuf, stableSalt }) {
  if (!stableSalt) {
    return {
      salt: crypto.randomBytes(SALT_BYTES),
      iv: crypto.randomBytes(IV_BYTES)
    }
  }
  const contentHash = crypto.createHash('sha256').update(plaintextBuf).digest('hex')
  const salt = crypto.createHmac('sha256', password).update(`salt:${canonicalId}:${contentHash}`).digest().subarray(0, SALT_BYTES)
  const iv = crypto.createHmac('sha256', password).update(`iv:${canonicalId}:${contentHash}`).digest().subarray(0, IV_BYTES)
  return { salt, iv }
}

function encryptPayload (payload, {
  password,
  scope = 'post',
  canonicalId = '',
  stableSalt = false,
  iterations = DEFAULT_ITERATIONS
}) {
  const secret = String(password ?? '')
  if (!secret) throw new Error('[encrypt] password must not be empty')
  const iter = normalizeIterations(iterations)
  const plaintextBuf = Buffer.from(JSON.stringify(payload), 'utf8')
  const { salt, iv } = deriveSaltAndIv({ password: secret, canonicalId, plaintextBuf, stableSalt: Boolean(stableSalt) })
  const key = crypto.pbkdf2Sync(Buffer.from(secret, 'utf8'), salt, iter, KEY_BYTES, 'sha256')
  const aad = Buffer.from(`${AAD_PREFIX}${scope}`, 'utf8')
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(aad)
  const encrypted = Buffer.concat([cipher.update(plaintextBuf), cipher.final()])
  const authTag = cipher.getAuthTag()
  // 与 Web Crypto AES-GCM 保持一致：密文末尾直接拼接 16 字节认证标签。
  const combined = Buffer.concat([encrypted, authTag])

  return {
    v: PROTOCOL_VERSION,
    scope,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ct: combined.toString('base64'),
    iter
  }
}

function decryptPayloadNode (envelope, password) {
  const secret = String(password ?? '')
  const salt = Buffer.from(envelope.salt, 'base64')
  const iv = Buffer.from(envelope.iv, 'base64')
  const combined = Buffer.from(envelope.ct, 'base64')
  const ciphertext = combined.subarray(0, combined.length - 16)
  const authTag = combined.subarray(combined.length - 16)
  const key = crypto.pbkdf2Sync(Buffer.from(secret, 'utf8'), salt, envelope.iter, KEY_BYTES, 'sha256')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(Buffer.from(`${AAD_PREFIX}${envelope.scope || 'post'}`, 'utf8'))
  decipher.setAuthTag(authTag)
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return JSON.parse(plain.toString('utf8'))
}

function safeJsonForScript (obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function resolveLabels (hexo, overrides = {}, postLang = null) {
  const rawLang = postLang || hexo?.config?.language
  const lang = Array.isArray(rawLang) ? rawLang[0] : (rawLang || 'en')
  const translate = key => {
    try {
      const fn = hexo?.theme?.i18n?.__(lang)
      const val = typeof fn === 'function' ? fn(key) : null
      if (val && val !== key) return val
    } catch {}
    return null
  }
  const defaults = {
    abstract: translate('encrypt.abstract') || 'This content is encrypted. Please enter the password to view.',
    message: translate('encrypt.message') || 'Enter password',
    wrong_pass_message: translate('encrypt.wrong_pass_message') || 'Incorrect password, please try again.',
    submit: translate('encrypt.submit') || 'Unlock',
    unlocking: translate('encrypt.unlocking') || 'Decrypting...',
    lock: translate('encrypt.lock') || 'Lock again',
    locked_notice: translate('encrypt.locked_notice') || 'Content unlocked',
    show_password: translate('encrypt.show_password') || 'Show password',
    hide_password: translate('encrypt.hide_password') || 'Hide password',
    no_crypto: translate('encrypt.no_crypto') || 'Decryption requires a secure HTTPS or localhost context.',
    empty_password: translate('encrypt.empty_password') || 'Please enter the password.'
  }
  return {
    ...defaults,
    ...(overrides.abstract ? { abstract: String(overrides.abstract) } : {}),
    ...(overrides.message ? { message: String(overrides.message) } : {}),
    ...(overrides.wrong_pass_message ? { wrong_pass_message: String(overrides.wrong_pass_message) } : {})
  }
}

function renderLockBox ({
  envelope,
  scope = 'post',
  blockId = 'post',
  cacheTtl = 0,
  lockButton = true,
  labels
}) {
  const inputId = `df-encrypt-input-${blockId.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  const payload = {
    ...envelope,
    id: blockId,
    ttl: normalizeCacheTtl(cacheTtl),
    lock_button: Boolean(lockButton),
    labels: {
      wrong_pass_message: labels.wrong_pass_message,
      empty_password: labels.empty_password,
      no_crypto: labels.no_crypto,
      submit: labels.submit,
      unlocking: labels.unlocking,
      lock: labels.lock,
      locked_notice: labels.locked_notice,
      show_password: labels.show_password,
      hide_password: labels.hide_password
    }
  }
  const abstractHtml = labels.abstract
    ? `<p class="df-encrypt-abstract">${escapeHTML(labels.abstract)}</p>`
    : ''
  const scopeClass = scope === 'block' ? 'df-encrypt-box df-encrypt-block' : 'df-encrypt-box df-encrypt-post'

  return `<div class="${scopeClass}" data-encrypt-scope="${escapeHTML(scope)}" data-encrypt-id="${escapeHTML(blockId)}" data-pagefind-ignore>` +
    abstractHtml +
    '<form class="df-encrypt-form" novalidate>' +
      '<div class="df-encrypt-xray">' +
        `<input id="${escapeHTML(inputId)}" class="df-encrypt-input" type="password" autocomplete="current-password" placeholder=" " required>` +
        `<label class="df-encrypt-label" for="${escapeHTML(inputId)}">${escapeHTML(labels.message)}</label>` +
        `<button type="button" class="df-encrypt-toggle" aria-label="${escapeHTML(labels.show_password)}" aria-pressed="false"><i class="fas fa-eye" aria-hidden="true"></i></button>` +
        '<svg class="df-encrypt-graphic" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">' +
          '<path d="M0,56.5c0,0,298.666,0,399.333,0C448.336,56.5,513.994,46,597,46c77.327,0,135,10.5,200.999,10.5c95.996,0,402.001,0,402.001,0"></path>' +
          '<path d="M0,2.5c0,0,298.666,0,399.333,0C448.336,2.5,513.994,13,597,13c77.327,0,135-10.5,200.999-10.5c95.996,0,402.001,0,402.001,0"></path>' +
        '</svg>' +
      '</div>' +
      `<button type="submit" class="df-encrypt-submit">${escapeHTML(labels.submit)}</button>` +
      '<p class="df-encrypt-error" role="alert" aria-live="polite"></p>' +
    '</form>' +
    `<script type="application/json" class="df-encrypt-payload">${safeJsonForScript(payload)}</script>` +
  '</div>'
}

module.exports = {
  AAD_PREFIX,
  DEFAULT_ITERATIONS,
  PROTOCOL_VERSION,
  decryptPayloadNode,
  encryptPayload,
  evaluatePasswordStrength,
  normalizeCacheTtl,
  normalizeIterations,
  renderLockBox,
  resolveLabels
}
