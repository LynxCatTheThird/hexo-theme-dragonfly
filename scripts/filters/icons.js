// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { deduplicateBodyWrapSvgs, transformIconsHtml } = require('../common/icons')

const isSvgIconMode = hexo => hexo?.theme?.config?.icons?.mode !== 'font'

// 优先级 90：在内置加密过滤器（100）之前转换正文图标，确保加密后解密恢复的 HTML 仍自带内联 SVG。
hexo.extend.filter.register('after_post_render', data => {
  if (!isSvgIconMode(hexo) || !data) return data
  if (typeof data.content === 'string') {
    data.content = transformIconsHtml(data.content)
  }
  if (typeof data.excerpt === 'string' && data.excerpt) {
    data.excerpt = transformIconsHtml(data.excerpt)
  }
  if (typeof data.more === 'string' && data.more) {
    data.more = transformIconsHtml(data.more)
  }
  return data
}, 90)

// 优先级 5：转换整页模板中的 Font Awesome 图标标签，并将 #body-wrap 内重复图标折叠为 <symbol>/<use> 精灵图。
hexo.extend.filter.register('after_render:html', html => {
  if (!isSvgIconMode(hexo)) return html
  return deduplicateBodyWrapSvgs(transformIconsHtml(html))
}, 5)
