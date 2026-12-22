// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { renderMermaidHtml } = require('../common/mermaid')

// 优先级 80：在数学公式（20）之后、图标内联（90）与加密过滤器（100）之前执行，
// 使加密文章在构建期就将双主题 Mermaid SVG 编入密文，解密后无需额外下载运行时即可展示。
hexo.extend.filter.register('after_post_render', async data => {
  const mermaidConfig = hexo.theme?.config?.charts?.mermaid
  if (!mermaidConfig?.enable || mermaidConfig.render === 'client' || !data) return data

  const opts = {
    mermaidConfig,
    darkmodeEnabled: hexo.theme?.config?.darkmode?.enable !== false,
    log: hexo.log,
    sourceLabel: data.source || data.path || ''
  }

  if (typeof data.content === 'string') {
    data.content = await renderMermaidHtml(data.content, opts)
  }
  if (typeof data.excerpt === 'string' && data.excerpt) {
    data.excerpt = await renderMermaidHtml(data.excerpt, opts)
  }
  if (typeof data.more === 'string' && data.more) {
    data.more = await renderMermaidHtml(data.more, opts)
  }
  return data
}, 80)
