// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
/**
 * 友情链接卡片标签。
 */

'use strict'

const { url_for, escapeHTML } = require('hexo-util')
const urlFor = url_for.bind(hexo)
const safeEscape = value => escapeHTML(value == null ? '' : String(value))

const flinkFn = (args, content) => {
  const data = hexo.render.renderSync({ text: content, engine: 'yaml' })
  if (!Array.isArray(data)) return '<div class="flink"></div>'
  let result = ''

  data.forEach(item => {
    if (!item || typeof item !== 'object') return
    const className = item.class_name ? `<div class="flink-name">${safeEscape(item.class_name)}</div>` : ''
    const classDesc = item.class_desc ? `<div class="flink-desc">${safeEscape(item.class_desc)}</div>` : ''
    const links = Array.isArray(item.link_list) ? item.link_list : []

    const listResult = links.map(link => {
      if (!link || typeof link !== 'object') return ''
      return `
      <div class="flink-list-item">
        <a href="${safeEscape(link.link)}" title="${safeEscape(link.name)}" target="_blank">
          <div class="flink-item-icon">
            <img class="no-lightbox" src="${safeEscape(link.avatar)}" onerror='this.onerror=null;this.src="${urlFor(hexo.theme.config.media.error_img.flink)}"' alt="${safeEscape(link.name)}" />
          </div>
          <div class="flink-item-name">${safeEscape(link.name)}</div>
          <div class="flink-item-desc" title="${safeEscape(link.descr)}">${safeEscape(link.descr)}</div>
        </a>
      </div>`
    }).join('')

    result += `${className}${classDesc}<div class="flink-list">${listResult}</div>`
  })

  return `<div class="flink">${result}</div>`
}

hexo.extend.tag.register('flink', flinkFn, { ends: true })
