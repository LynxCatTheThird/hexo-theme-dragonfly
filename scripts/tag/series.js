// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
/**
 * 文章系列标签。
 * 语法：
 * {% series [series name] %}
 * 用法：
 * {% series %}
 * {% series series1 %}
 */

'use strict'

const { url_for: urlForRaw, escapeHTML } = require('hexo-util')
const urlFor = urlForRaw.bind(hexo)

// 遍历文章一次，按系列名称分组，存入 hexo._seriesGroups 供标签和辅助函数共用。
function buildSeriesGroups () {
  const groups = Object.create(null)
  const posts = hexo.model('Post').toArray()
  for (let i = 0, len = posts.length; i < len; i++) {
    const p = posts[i]
    if (p.published === false || !p.series) continue
    if (!groups[p.series]) groups[p.series] = []
    groups[p.series].push({
      title: p.title,
      path: p.path,
      date: p.date ? p.date.valueOf() : 0,
      cover: p.cover,
      cover_type: p.cover_type
    })
  }
  return groups
}

// 在 Hexo render_post（默认优先级 10）之前、配置初始化（优先级 1）之后重建分组。
hexo.extend.filter.register('before_generate', () => {
  const { series, aside } = hexo.theme.config || {}
  if (!series?.enable && !aside?.card_post_series?.enable) {
    hexo._seriesGroups = Object.create(null)
    return
  }
  hexo._seriesGroups = buildSeriesGroups()
}, 5)

function series (args) {
  const { series } = hexo.theme.config
  if (!series.enable) {
    hexo.log.warn('Series plugin is disabled in the theme config')
    return ''
  }

  const groupName = args.length ? args[0] : this.series

  if (!groupName) {
    hexo.log.warn('No series specified')
    return ''
  }

  const groups = hexo._seriesGroups || (hexo._seriesGroups = buildSeriesGroups())
  const source = groups[groupName]

  if (!source || !source.length) {
    hexo.log.warn(`There is no series named "${groupName}"`)
    return ''
  }

  const isAsc = (series.order || 1) === 1
  const isSortByTitle = series.order_by === 'title'

  // 复制后再排序，保留共享分组的顺序。
  const seriesArr = source.slice().sort((a, b) => {
    const itemA = isSortByTitle ? String(a.title || '').toUpperCase() : a.date
    const itemB = isSortByTitle ? String(b.title || '').toUpperCase() : b.date
    return itemA < itemB ? (isAsc ? -1 : 1) : itemA > itemB ? (isAsc ? 1 : -1) : 0
  })

  const listItems = seriesArr.map(ele => {
    const title = escapeHTML(ele.title || '')
    return `<li><a href="${urlFor(ele.path)}" title="${title}">${title}</a></li>`
  }).join('')

  return series.number ? `<ol class="series-items">${listItems}</ol>` : `<ul class="series-items">${listItems}</ul>`
}

hexo.extend.tag.register('series', series, { ends: false })
