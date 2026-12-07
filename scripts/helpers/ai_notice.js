// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
'use strict'

const { resolveAiNotice, buildAigcMeta } = require('../common/ai_notice')

hexo.extend.helper.register('ai_notice_info', function (page) {
  return resolveAiNotice(page || this.page)
})

hexo.extend.helper.register('aigc_meta_json', function (aiInfo, page) {
  const targetPage = page || this.page
  const themeConfig = this.theme || hexo.theme?.config || {}
  const siteConfig = this.config || hexo.config || {}
  return buildAigcMeta(aiInfo, targetPage, themeConfig.ai_notice, siteConfig, this.full_url_for)
})
