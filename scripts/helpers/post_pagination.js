// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { resolvePostPagination } = require('../common/related')

hexo.extend.helper.register('post_pagination', function (page, sitePosts) {
  const themeCfg = this.theme || hexo.theme?.config
  const posts = sitePosts || this.site?.posts
  return resolvePostPagination(page, posts, themeCfg)
})
