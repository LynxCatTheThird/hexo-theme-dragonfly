// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { preconnect } = require('../common/assets')

const insertPreconnect = (html, links) => {
  if (!links) return html
  const viewport = /<meta\b[^>]*name=["']viewport["'][^>]*>/i
  if (viewport.test(html)) return html.replace(viewport, match => match + links)
  const headOpen = /<head\b[^>]*>/i
  if (headOpen.test(html)) return html.replace(headOpen, match => match + links)
  return html.replace('</head>', links + '</head>')
}

hexo.extend.filter.register('after_render:html', html => {
  if (!html.includes('</head>')) return html
  const theme = hexo.theme.config
  const urls = [
    ...Object.values(theme.asset || {}), theme.blog_title_font?.font_link,
    theme.visitor_counter?.api_url, theme.preloader?.pace_css_url
  ]
  return insertPreconnect(html, preconnect(html, urls, hexo.config.url))
}, 1)
