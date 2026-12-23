// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const SAFE_URL_RE = /^(?:https?:\/\/|\/(?!\/))/i
const EXTERNAL_URL_RE = /^https?:\/\//i
const EMAIL_RE = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/

function sanitizeCoAuthorUrl (raw) {
  if (raw == null) return null
  const value = String(raw).trim()
  if (!value || /[\s<>]/.test(value)) return null
  if (!SAFE_URL_RE.test(value)) return null
  return value
}

function sanitizeCoAuthorEmail (raw) {
  if (raw == null) return null
  const value = String(raw).trim().replace(/^mailto:/i, '').trim()
  if (!value || !EMAIL_RE.test(value)) return null
  return value
}

function normalizeCoAuthorType (entry) {
  if (!entry || typeof entry !== 'object') return 'human'
  if (entry.ai === true) return 'ai'
  const raw = String(entry.type ?? '').trim().toLowerCase()
  if (raw === 'ai') return 'ai'
  return 'human'
}

function normalizeEntry (item) {
  if (item == null) return null
  if (typeof item === 'string') {
    const name = item.trim()
    if (!name) return null
    return { name, type: 'human', email: null, url: null, external: false }
  }
  if (typeof item !== 'object' || Array.isArray(item)) return null
  const name = item.name != null ? String(item.name).trim() : ''
  if (!name) return null
  const url = sanitizeCoAuthorUrl(item.url ?? item.link ?? item.href)
  const email = sanitizeCoAuthorEmail(item.email ?? item.mail)
  const type = normalizeCoAuthorType(item)
  return {
    name,
    type,
    email,
    url,
    external: Boolean(url && EXTERNAL_URL_RE.test(url))
  }
}

/**
 * 解析文章 Front matter 中的共同作者列表（支持 co_authors 与 coauthors）。
 */
function resolveCoAuthors (page) {
  if (!page || typeof page !== 'object') return []
  const raw = page.co_authors !== undefined ? page.co_authors : page.coauthors
  if (raw == null || raw === false) return []
  const list = Array.isArray(raw) ? raw : [raw]
  const result = []
  for (const item of list) {
    const normalized = normalizeEntry(item)
    if (normalized) result.push(normalized)
  }
  return result
}

module.exports = {
  resolveCoAuthors,
  sanitizeCoAuthorUrl,
  sanitizeCoAuthorEmail
}
