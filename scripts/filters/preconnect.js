// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { preconnect } = require('../common/assets')

// 按需交互或滚动触发的延迟资源，不提前抢占首屏预连接；瀑布流首页需要的 egjs 会通过 <link rel="preload"> 自行触发。
const LAZY_ASSET_KEYS = new Set([
  'egjs_infinitegrid', 'photoswipe', 'photoswipe_core', 'photoswipe_css',
  'medium_zoom', 'echarts', 'mermaid', 'chartjs'
])
const COMMENT_ASSET_KEYS = new Set([
  'waline_js', 'waline_css', 'twikoo', 'artalk_js', 'artalk_css'
])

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
  const lazyComments = theme.comments?.lazyload !== false
  const assetUrls = Object.entries(theme.asset || {})
    .filter(([key]) => !LAZY_ASSET_KEYS.has(key) && !(lazyComments && COMMENT_ASSET_KEYS.has(key)))
    .map(([, url]) => url)
  const urls = [
    ...assetUrls, theme.font?.title_link,
    theme.visitor_counter?.api_url
  ]
  return insertPreconnect(html, preconnect(html, urls, hexo.config.url))
}, 1)
