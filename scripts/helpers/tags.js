// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
'use strict'

const { orderPostTags, filterVisibleTags } = require('../common/tags')

hexo.extend.helper.register('ordered_tags', function (post, options = {}) {
  const ordered = orderPostTags(post, hexo)
  if (options.filterAi === false) return ordered
  return filterVisibleTags(ordered, this.theme || hexo.theme?.config)
})

hexo.extend.helper.register('visible_tags', function (tags) {
  return filterVisibleTags(tags, this.theme || hexo.theme?.config)
})
