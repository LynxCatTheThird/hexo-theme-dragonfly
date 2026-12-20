// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
'use strict'

const { truncateContent, postDesc } = require('../common/postDesc')
const { prettyUrls, stripHTML, escapeHTML } = require('hexo-util')
const { formatDateInTimezone } = require('../common/date')
const { renderInlineSvg, resolveFaIcon, transformIconsHtml } = require('../common/icons')

const absoluteUrlPattern = /^(?:[a-z][a-z\d+.-]*:)?\/\//i
const relativeUrlPattern = /^(\.\/|\.\.\/|\/|[^/]+\/).*$/
const colorPattern = /^(#|rgb|rgba|hsl|hsla)/i
const cssFunctionPattern = /^[a-z-]+\(/i
const simpleFilePattern = /\.(png|jpg|jpeg|gif|bmp|webp|avif|svg|tiff)$/i
const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const isBgImageUrl = value => {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed || colorPattern.test(trimmed) || cssFunctionPattern.test(trimmed)) return false
  return absoluteUrlPattern.test(trimmed) || relativeUrlPattern.test(trimmed) || simpleFilePattern.test(trimmed)
}

const resolveTopImg = (page, globalPageType, theme) => {
  const banner = theme?.banner || {}
  if (!banner.enable || page?.top_img === false) return false
  const returnTopImg = img => (img !== false ? img || banner.default : false)
  switch (globalPageType) {
    case 'post':
      return page.top_img || page.cover || banner.default
    case 'page':
      return page.top_img || banner.default
    case 'tag':
      return (banner.tag_per && banner.tag_per[page.tag]) || returnTopImg(banner.tag)
    case 'category':
      return (banner.category_per && banner.category_per[page.category]) || returnTopImg(banner.category)
    case 'home':
      return returnTopImg(banner.index)
    case 'archive':
      return returnTopImg(banner.archive)
    default:
      return page?.top_img || banner.default
  }
}

const { version: themeVersion } = require('../../package.json')

hexo.extend.helper.register('truncate', truncateContent)

hexo.extend.helper.register('postDesc', data => {
  return postDesc(data, hexo)
})

hexo.extend.helper.register('cloudTags', function (options = {}) {
  const env = this
  let { source, minfontsize, maxfontsize, limit, unit = 'px', order_by, orderby, order = 1, page = 'tags', custom_colors } = options
  orderby = order_by || orderby

  const list = typeof source?.toArray === 'function' ? source.toArray() : Array.from(source || [])

  const shuffle = arr => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const temp = arr[i]
      arr[i] = arr[j]
      arr[j] = temp
    }
    return arr
  }

  const getRandomColor = () => {
    const r = Math.floor(Math.random() * 201)
    const g = Math.floor(Math.random() * 201)
    const b = Math.floor(Math.random() * 201)
    return `rgb(${Math.max(r, 50)}, ${Math.max(g, 50)}, ${Math.max(b, 50)})`
  }

  const colors = typeof custom_colors === 'string' ? [custom_colors] : Array.isArray(custom_colors) ? custom_colors : []
  const userColors = colors.filter(color => color != null).map(color => String(color).trim()).filter(Boolean)

  const generateStyle = (size, unit, page, color) => {
    const colorStyle = page === 'tags' ? `background-color: ${color};` : `color: ${color};`
    return `font-size: ${parseFloat(size.toFixed(2))}${unit}; ${colorStyle}`
  }

  const isDesc = order === -1 || order === '-1' || (typeof order === 'string' && order.trim().toLowerCase() === 'desc')
  const dir = isDesc ? -1 : 1
  let sortedSource = orderby === 'random'
    ? shuffle(list.slice())
    : list.slice().sort((a, b) => {
      const valA = orderby === 'length' ? a.length : String(a[orderby || 'name'] ?? '')
      const valB = orderby === 'length' ? b.length : String(b[orderby || 'name'] ?? '')
      if (valA < valB) return -dir
      if (valA > valB) return dir
      return 0
    })

  if (limit > 0) {
    sortedSource = sortedSource.slice(0, limit)
  }

  const sizes = [...new Set(sortedSource.map(tag => tag.length).sort((a, b) => a - b))]
  const sizeMap = new Map(sizes.map((size, index) => [size, index]))
  const length = sizes.length - 1

  return sortedSource.map((tag, idx) => {
    const ratio = length ? sizeMap.get(tag.length) / length : 0
    const size = minfontsize + ((maxfontsize - minfontsize) * ratio)

    const color = userColors.length ? userColors[idx % userColors.length] : getRandomColor()
    const style = generateStyle(size, unit, page, color)
    const className = userColors.length ? ' class="tag-cloud-item"' : ''
    return `<a href="${env.url_for(tag.path)}"${className} style="${style}">${escapeHTML(tag.name)}</a>`
  }).join('')
})

hexo.extend.helper.register('urlNoIndex', function (url = null, trailingIndex = false, trailingHtml = false) {
  return prettyUrls(url || this.url, { trailing_index: trailingIndex, trailing_html: trailingHtml })
})

hexo.extend.helper.register('injectHtml', data => {
  return data ? data.join('') : ''
})

hexo.extend.helper.register('findArchivesTitle', function (page, menu, date) {
  if (page.year) {
    const dateStr = page.month ? `${page.year}-${page.month}` : `${page.year}`
    const dateFormat = page.month ? hexo.theme.config.aside.card_archives.format : 'YYYY'
    return date(dateStr, dateFormat)
  }

  const defaultTitle = this._p('page.archives')
  if (!menu) return defaultTitle
  const archiveDir = String(hexo.config.archive_dir || 'archives').replace(/^\/+|\/+$/g, '')
  const archivePath = this.url_for(archiveDir)
  const normalizedArchivePath = archivePath.endsWith('/') ? archivePath : `${archivePath}/`
  const archivePathRegex = new RegExp(`${escapeRegex(normalizedArchivePath)}(?:$|[?#])`)
  const archiveDirRegex = new RegExp(`/${escapeRegex(archiveDir)}/(?:$|[?#])`)

  const loop = m => {
    for (const [key, value] of Object.entries(m)) {
      if (value && typeof value === 'object') {
        const result = loop(value)
        if (result) return result
      }

      if (typeof value === 'string') {
        const linkPath = value.split('||')[0].trim()
        if (archivePathRegex.test(linkPath) || archiveDirRegex.test(linkPath)) {
          return key
        }
      }
    }
  }

  return loop(menu) || defaultTitle
})

hexo.extend.helper.register('isBgImageUrl', isBgImageUrl)

hexo.extend.helper.register('resolveTopImg', resolveTopImg)

hexo.extend.helper.register('renderFaIcon', className => {
  const cls = String(className || '').trim()
  if (!cls) return ''
  if (hexo.theme?.config?.icons?.mode === 'font') return `<i class="${escapeHTML(cls)}"></i>`
  const icon = resolveFaIcon(cls)
  if (!icon) return `<i class="${escapeHTML(cls)}"></i>`
  return `<i class="${escapeHTML(cls)} df-svg-icon">${renderInlineSvg(icon)}</i>`
})

hexo.extend.helper.register('getBgPath', function (path) {
  if (!path) return ''

  if (colorPattern.test(path)) {
    return `background-color: ${path};`
  } else if (isBgImageUrl(path)) {
    return `background-image: url(${this.url_for(path)});`
  } else {
    return `background: ${path};`
  }
})

hexo.extend.helper.register('shuoshuoFN', (data, page) => {
  const { limit } = page

  // 复制列表，保留原始数据顺序。
  let processedData = data.map(item => ({ ...item }))

  // 检查时间范围的起始日期。
  const isValidDate = date => !isNaN(Date.parse(date))

  // 按日期排序。
  processedData.sort((a, b) => Date.parse(b.date) - Date.parse(a.date))

  // 按配置应用数量或时间范围限制。
  if (limit && limit.type === 'num' && limit.value > 0) {
    processedData = processedData.slice(0, limit.value)
  } else if (limit && limit.type === 'date' && isValidDate(limit.value)) {
    const limitDate = Date.parse(limit.value)
    processedData = processedData.filter(item => Date.parse(item.date) >= limitDate)
  }

  // Hexo 已将时间解析为 UTC，按站点时区还原并保留偏移，避免前端重复转换。
  const timezone = hexo.config.timezone
  const mathConfig = hexo.theme?.config?.math
  const mathPlaceholderPattern = /<span class="math-source" data-display="([01])" data-tex="([^"]*)">[\s\S]*?<\/span>/g
  processedData.forEach(item => {
    const formatted = formatDateInTimezone(item.date, timezone)
    if (formatted) item.date = formatted

    // 交由 Hexo 渲染标签插件和 Markdown。
    const mockPost = {
      content: item.content,
      source: item.source || page.source || '',
      full_source: page.full_source || '',
      path: page.path || '',
      layout: item.layout || page.layout || 'post',
      raw: item.raw || item.content,
      draft: false,
      published: true
    }
    try {
      hexo.execFilterSync('before_post_render', mockPost, { context: hexo })
    } catch (e) {
      // 插件渲染失败时回退到 Markdown。
    }
    item.content = mockPost.content

    const codeBlocks = []
    item.content = item.content.replace(/<hexoPostRenderCodeBlock>([\s\S]*?)<\/hexoPostRenderCodeBlock>/g, (_, c) => {
      codeBlocks.push(c)
      return `<!--CODEBLOCK_${codeBlocks.length - 1}-->`
    })

    try {
      item.content = hexo.extend.tag.env.renderString(item.content, {})
    } catch (e) {
      // 标签渲染失败时回退到 Markdown。
    }

    item.content = hexo.render.renderSync({ text: item.content, engine: 'markdown' })

    if (item.content.includes('class="math-source"')) {
      const useKatex = mathConfig?.per_page && mathConfig?.use === 'katex' && page.math !== false && page.katex !== false
      let katex = null
      if (useKatex) {
        try {
          katex = require('katex')
          if (mathConfig.katex?.mhchem) require('katex/contrib/mhchem')
        } catch {}
      }
      item.content = item.content.replace(mathPlaceholderPattern, (_, displayFlag, encoded) => {
        let source = ''
        try { source = decodeURIComponent(encoded) } catch { source = encoded }
        const displayMode = displayFlag === '1'
        if (katex) {
          return katex.renderToString(source, { throwOnError: false, ...(mathConfig.katex?.options || {}), displayMode })
        }
        return escapeHTML((displayMode ? '$$' : '$') + source + (displayMode ? '$$' : '$'))
      })
    }

    item.content = item.content.replace(/<!--CODEBLOCK_(\d+)-->/g, (_, i) => codeBlocks[+i])
    if (hexo.theme?.config?.icons?.mode !== 'font') {
      item.content = transformIconsHtml(item.content)
    }
  })

  return processedData
})

hexo.extend.helper.register('getPageType', (page, isHome) => {
  const { layout, tag, category, type, archive } = page
  if (layout) return layout
  if (tag) return 'tag'
  if (category) return 'category'
  if (archive) return 'archive'
  if (type) {
    if (type === 'tags' || type === 'categories' || type === '404') return type
    else return 'page'
  }
  if (isHome) return 'home'
  return 'post'
})

hexo.extend.helper.register('getVersion', () => {
  return { hexo: hexo.version, theme: themeVersion }
})

hexo.extend.helper.register('safeJSON', data => {
  if (data === undefined) return 'undefined'
  // 转义脚本结束标签，安全嵌入 JSON。
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
})

const charBasedRange = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af\u1100-\u11ff]/g

const countWords = text => {
  if (!text) return 0
  const charCount = (text.match(charBasedRange) || []).length
  const remaining = text.replace(charBasedRange, ' ').trim()
  const wordCount = remaining ? remaining.split(/\s+/).length : 0
  return charCount + wordCount
}

const formatCount = num => {
  if (num >= 100000) {
    return Math.round(num / 1000) + 'k'
  }
  return num
}

hexo.extend.helper.register('wordcount', page => {
  return formatCount(countWords(stripHTML(page.encrypt ? (page._encrypt_origin || page.origin || '') : page.content || '')))
})

hexo.extend.helper.register('min2read', (page, options = {}) => {
  const { cn = 300, en = 160 } = options
  const text = stripHTML(page.encrypt ? (page._encrypt_origin || page.origin || '') : page.content || '')
  const charCount = (text.match(charBasedRange) || []).length
  const remaining = text.replace(charBasedRange, ' ').trim()
  const wordCount = remaining ? remaining.split(/\s+/).length : 0
  const minutes = Math.ceil(charCount / cn + wordCount / en)
  return minutes < 1 ? 1 : minutes
})

hexo.extend.helper.register('totalcount', site => {
  if (!site || !site.posts) return 0
  let total = 0
  site.posts.forEach(post => {
    total += countWords(stripHTML(post.encrypt ? (post._encrypt_origin || post.origin || '') : post.content || ''))
  })
  return formatCount(total)
})
