// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
/* eslint-disable camelcase */
/**
 * 上游：Butterfly（Jerry 及贡献者）。
 * 相关文章推荐（Dragonfly 升级为确定性多信号混合算法：系列 + 多级分类 + 标签 IDF + 标题正文 TF-IDF）。
 */

'use strict'

const { postDesc } = require('../common/postDesc')
const { getRelatedPosts } = require('../common/related')

hexo.extend.helper.register('related_posts', function (currentPost, sitePosts) {
  const themeCfg = this.theme || hexo.theme?.config
  const posts = sitePosts || this.site?.posts
  const relatedPostsList = getRelatedPosts(currentPost, posts, themeCfg, hexo)

  if (!relatedPostsList.length) return ''

  const hexoConfig = hexo.config
  const dateType = themeCfg?.post?.related?.date_type || 'created'
  const headlineLang = this._p('post.recommend')

  let result = '<div class="relatedPosts">'
  result += `<div class="headline"><i class="fas fa-thumbs-up fa-fw"></i><span>${headlineLang}</span></div>`
  result += '<div class="relatedPosts-list">'

  for (let i = 0; i < relatedPostsList.length; i++) {
    const item = relatedPostsList[i]
    let { cover, title, path, cover_type, created, updated, post } = item
    const { escape_html, url_for, date } = this
    cover = cover || 'var(--default-bg-color)'
    title = escape_html(title)
    const desc = post.postDesc || postDesc(post, hexo)
    const className = desc ? 'pagination-related' : 'pagination-related no-desc'
    result += `<a class="${className}" href="${url_for(path)}" title="${title}">`
    if (cover_type === 'img') {
      result += `<img class="cover" src="${url_for(cover)}" alt="cover">`
    } else {
      result += `<div class="cover" style="background: ${cover}"></div>`
    }
    if (dateType === 'created') {
      result += `<div class="info text-center"><div class="info-1"><div class="info-item-1"><i class="fas fa-calendar-alt fa-fw"></i> ${date(created, hexoConfig.date_format)}</div>`
    } else {
      result += `<div class="info text-center"><div class="info-1"><div class="info-item-1"><i class="fas fa-history fa-fw"></i> ${date(updated, hexoConfig.date_format)}</div>`
    }
    result += `<div class="info-item-2">${title}</div></div>`

    if (desc) {
      result += `<div class="info-2"><div class="info-item-1">${desc}</div></div>`
    }
    result += '</div></a>'
  }

  result += '</div></div>'
  return result
})
