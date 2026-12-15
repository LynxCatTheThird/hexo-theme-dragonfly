// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
/**
 * Stylus 样式渲染器。
 */

'use strict'

hexo.extend.filter.register('stylus:renderer', style => {
  const { syntax_highlighter: syntaxHighlighter, highlight = {}, shiki = {} } = hexo.config
  const themeShiki = hexo.theme?.config?.code_blocks?.shiki || {}
  let { enable: highlightEnable, line_number: highlightLineNumber } = highlight
  let shikiEnable = false
  const shikiLineNumber = shiki.line_number ?? themeShiki.line_number ?? true

  // 兼容 Hexo 7 及更高版本。
  if (syntaxHighlighter) {
    highlightEnable = syntaxHighlighter === 'highlight.js'
    shikiEnable = syntaxHighlighter === 'shiki'
  }

  const rawLang = Array.isArray(hexo.config.language) ? hexo.config.language[0] : hexo.config.language
  const language = String(rawLang || '').toLowerCase()

  style.define('$highlight_enable', Boolean(highlightEnable))
    .define('$highlight_line_number', Boolean(highlightLineNumber))
    .define('$shiki_enable', Boolean(shikiEnable))
    .define('$shiki_line_number', Boolean(shikiLineNumber))
    .define('$language', language)
})
