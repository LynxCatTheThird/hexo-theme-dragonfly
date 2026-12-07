// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
'use strict'

const AI_LEVEL_PATTERN = /^A([0-4])$/i

const normalizeAiLevel = value => {
  if (typeof value !== 'string') return null
  const match = value.trim().match(AI_LEVEL_PATTERN)
  return match ? `A${match[1]}` : null
}

const extractTagList = tags => {
  if (!tags) return []
  if (Array.isArray(tags)) return tags
  if (Array.isArray(tags.data)) return tags.data
  if (typeof tags.toArray === 'function') return tags.toArray()
  return Array.from(tags)
}

const resolveAiNotice = page => {
  if (!page || page.ai === false) return null

  if (typeof page.ai === 'string') {
    const level = normalizeAiLevel(page.ai)
    return level ? { level, note: null, producer: null, fromTag: false } : null
  }

  if (page.ai && typeof page.ai === 'object') {
    const level = normalizeAiLevel(String(page.ai.level || ''))
    if (!level) return null
    return {
      level,
      note: page.ai.note ? String(page.ai.note) : null,
      producer: page.ai.producer ? String(page.ai.producer) : null,
      fromTag: false
    }
  }

  // 未填写 ai 字段时，兼容读取文章标签中的 A0–A4，并按较高参与等级取值。
  let maxDigit = -1
  for (const tag of extractTagList(page.tags)) {
    const match = typeof tag?.name === 'string' && tag.name.trim().match(AI_LEVEL_PATTERN)
    if (match) {
      const digit = Number(match[1])
      if (digit > maxDigit) maxDigit = digit
    }
  }
  if (maxDigit >= 0) {
    return { level: `A${maxDigit}`, note: null, producer: null, fromTag: true }
  }

  return null
}

const extractHostname = url => {
  if (!url) return ''
  try {
    return new URL(String(url)).hostname || ''
  } catch {
    return ''
  }
}

const buildAigcMeta = (aiInfo, page, themeAiConfig, siteConfig, fullUrlFor) => {
  if (!aiInfo || aiInfo.level === 'A0') return null
  const metaConfig = themeAiConfig?.meta || {}
  const propagateId = page?.permalink || (typeof fullUrlFor === 'function' ? fullUrlFor(page?.path || '') : page?.path || '')
  return JSON.stringify({
    Label: '1',
    ContentProducer: aiInfo.producer || metaConfig.producer || siteConfig?.author || '',
    ProduceID: String(page?.abbrlink || page?.path || ''),
    ReservedCode1: aiInfo.level,
    ContentPropagator: metaConfig.propagator || extractHostname(siteConfig?.url) || siteConfig?.title || '',
    PropagateID: propagateId,
    ReservedCode2: ''
  })
}

module.exports = {
  normalizeAiLevel,
  resolveAiNotice,
  buildAigcMeta
}
