// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { addNofollow } = require('../common/nofollow')

const getConfig = () => hexo.theme.config.seo?.nofollow || {}

hexo.extend.filter.register('after_render:html', html => {
  const { enable, field, exclude } = getConfig()
  if (!enable || field === 'post') return html
  return addNofollow(html, { siteUrl: hexo.config.url, exclude })
})

hexo.extend.filter.register('after_post_render', data => {
  const { enable, field, exclude } = getConfig()
  if (enable && field === 'post') {
    data.content = addNofollow(data.content, { siteUrl: hexo.config.url, exclude })
  }
  return data
})
