// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
export const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

export const safeUrl = (raw, fallback = '') => {
  const trimmed = String(raw ?? '').trim()
  if (!trimmed) return fallback
  try {
    const resolved = new URL(trimmed, location.origin)
    return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : fallback
  } catch {
    return fallback
  }
}
