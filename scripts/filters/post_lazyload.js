// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
// 原生懒加载保留图片地址及作者设置的属性，并为本地图片自动补全固有宽高以防布局抖动。
const path = require('node:path')
const { rewriteImages } = require('../common/images')
const transform = content => rewriteImages(content, {
  root: hexo.config.root,
  assetRoots: [hexo.source_dir, hexo.theme_dir ? path.join(hexo.theme_dir, 'source') : ''].filter(Boolean)
})
hexo.extend.filter.register('after_render:html', html => {
  const { enable, field } = hexo.theme.config.media.lazyload
  return enable && field === 'site' ? transform(html) : html
})
hexo.extend.filter.register('after_post_render', data => {
  const { enable, field } = hexo.theme.config.media.lazyload
  if (enable && field === 'post') data.content = transform(data.content)
  return data
})
