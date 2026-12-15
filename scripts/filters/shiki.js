// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const {
  resolveShikiConfig,
  extractCodeLanguages,
  ensureShikiLoaded,
  highlightShiki,
  disposeShiki
} = require('../common/shiki')

// 在 Hexo 内置反引号代码块渲染器（优先级 10）之前按需预热 Shiki 主题与语言。
hexo.extend.filter.register('before_post_render', async data => {
  if (hexo.config.syntax_highlighter !== 'shiki') return data
  if (!data || typeof data.content !== 'string') return data

  const { hasCodeBlock, langs } = extractCodeLanguages(data.content)
  if (!hasCodeBlock && !langs.length) return data

  const cfg = resolveShikiConfig(hexo)
  const excludes = new Set(cfg.exclude_languages)
  const mermaidCfg = hexo.theme?.config?.charts?.mermaid
  if (mermaidCfg?.enable && mermaidCfg?.code_write) excludes.add('mermaid')

  const neededLangs = langs.filter(lang => !excludes.has(lang))
  await ensureShikiLoaded({
    themes: [cfg.themes.light, cfg.themes.dark],
    langs: neededLangs,
    hexo
  })
  return data
}, 9.5)

hexo.extend.highlight.register('shiki', function (code, options) {
  return highlightShiki(code, options, this)
})

hexo.on('exit', () => {
  disposeShiki()
})
