// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const AI_LEVEL_PATTERN = /^A([0-4])$/i
const MAX_CACHE_ENTRIES = 1000
const rawTagsCache = new Map()

const isAiLevelTag = name => typeof name === 'string' && AI_LEVEL_PATTERN.test(name.trim())

const extractFrontMatterBlock = raw => {
  if (typeof raw !== 'string') return ''
  const text = raw.replace(/^\uFEFF/, '')
  const fenced = text.match(/^(?:-{3,})\r?\n([\s\S]*?)\r?\n(?:-{3,}|\.{3,})(?:\r?\n|$)/)
  if (fenced) return fenced[1]
  const legacy = text.match(/^([A-Za-z_][\w-]*:[\s\S]*?)\r?\n(?:-{3,}|;{3,})(?:\r?\n|$)/)
  return legacy ? legacy[1] : ''
}

const stripYamlScalar = value => {
  const trimmed = value.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

// 在轻量测试 mock 缺少 hexo.render 时，解析基础 YAML 的 tags/tag 列表。
const stripInlineComment = value => {
  const trimmed = value.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed
  }
  return trimmed.replace(/\s+#.*$/, '').trim()
}

const parseTagsFallback = fmText => {
  const lines = fmText.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^tags?:\s*(.*)$/)
    if (!match) continue
    const inline = stripInlineComment(match[1])
    if (inline.startsWith('[') && inline.endsWith(']')) {
      return inline.slice(1, -1).split(',').map(stripYamlScalar).filter(Boolean)
    }
    if (inline && inline !== 'null' && inline !== '~') {
      return [stripYamlScalar(inline)]
    }
    const items = []
    for (let j = i + 1; j < lines.length; j++) {
      const itemMatch = lines[j].match(/^\s*-\s+(.+?)\s*$/)
      if (itemMatch) {
        items.push(stripYamlScalar(stripInlineComment(itemMatch[1])))
      } else if (/^\s*#/.test(lines[j]) || !lines[j].trim()) {
        continue
      } else {
        break
      }
    }
    return items
  }
  return null
}

const normalizeTagNames = rawTags => {
  if (rawTags == null) return null
  const arr = Array.isArray(rawTags) ? rawTags : [rawTags]
  return arr
    .filter(item => item != null && item !== '')
    .map(item => String(item))
}

const extractFrontMatterTags = (raw, hexo) => {
  if (typeof raw !== 'string') return null
  const fmText = extractFrontMatterBlock(raw)
  if (!fmText) return null

  const useHexoYaml = typeof hexo?.render?.renderSync === 'function'
  const cacheKey = `${useHexoYaml ? '1' : '0'}:${fmText}`
  if (rawTagsCache.has(cacheKey)) return rawTagsCache.get(cacheKey)

  let parsedNames = null
  if (useHexoYaml) {
    try {
      const data = hexo.render.renderSync({ text: fmText, engine: 'yaml' })
      if (data && typeof data === 'object') {
        parsedNames = normalizeTagNames(data.tags !== undefined ? data.tags : data.tag)
      }
    } catch {
      parsedNames = parseTagsFallback(fmText)
    }
  } else {
    parsedNames = parseTagsFallback(fmText)
  }

  if (rawTagsCache.size >= MAX_CACHE_ENTRIES) rawTagsCache.clear()
  rawTagsCache.set(cacheKey, parsedNames)
  return parsedNames
}

const toTagArray = tags => {
  if (!tags) return []
  if (Array.isArray(tags)) return tags
  if (Array.isArray(tags.data)) return tags.data
  if (typeof tags.toArray === 'function') return tags.toArray()
  return Array.from(tags)
}

const orderPostTags = (post, hexo) => {
  const list = toTagArray(post?.tags)
  if (!list.length) return []
  const names = extractFrontMatterTags(post?.raw, hexo)
  if (!names || !names.length) return list.slice()

  const byName = new Map()
  for (const tag of list) {
    if (tag && tag.name != null && !byName.has(tag.name)) {
      byName.set(tag.name, tag)
    }
  }

  const ordered = []
  for (const name of names) {
    if (byName.has(name)) {
      ordered.push(byName.get(name))
      byName.delete(name)
    }
  }
  for (const rest of byName.values()) {
    ordered.push(rest)
  }
  return ordered
}

const shouldHideAiTags = themeConfig => Boolean(themeConfig?.notice?.ai?.enable && themeConfig?.notice?.ai?.hide_tags)

const filterVisibleTags = (tags, themeConfig) => {
  if (!tags) return []
  const hideAi = shouldHideAiTags(themeConfig)
  if (!hideAi) return tags
  if (Array.isArray(tags)) {
    return tags.filter(tag => !isAiLevelTag(tag?.name))
  }
  if (typeof tags.filter === 'function') {
    return tags.filter(tag => !isAiLevelTag(tag?.name))
  }
  return toTagArray(tags).filter(tag => !isAiLevelTag(tag?.name))
}

module.exports = {
  isAiLevelTag,
  extractFrontMatterTags,
  orderPostTags,
  shouldHideAiTags,
  filterVisibleTags
}
