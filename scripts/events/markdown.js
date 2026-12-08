// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const MarkdownIt = require('markdown-it')
const { tex } = require('@mdit/plugin-tex')
const { escapeHTML, deepMerge } = require('hexo-util')
const defaultConfig = require('../common/default_config')

const PLUGIN_NAMES = ['abbr', 'dl', 'footnote', 'ins', 'mark', 'sub', 'sup', 'tasklist', 'spoiler']

const resolveAnchorOptions = (anchorConfig, anchorPlugin) => {
  const { enable: _enable, permalink, ...rest } = anchorConfig || {}
  const options = { ...rest }
  const permalinkMap = anchorPlugin.permalink
  if (typeof permalink === 'string' && permalinkMap && Object.hasOwn(permalinkMap, permalink) && typeof permalinkMap[permalink] === 'function') {
    options.permalink = permalinkMap[permalink]()
  } else if (permalink && typeof permalink === 'object' && permalinkMap && Object.hasOwn(permalinkMap, permalink.type) && typeof permalinkMap[permalink.type] === 'function') {
    const { type, ...permalinkOpts } = permalink
    options.permalink = permalinkMap[type](permalinkOpts)
  } else {
    options.permalink = false
  }
  return options
}

const createRenderer = mdConfig => {
  const md = new MarkdownIt({
    html: mdConfig.html,
    xhtmlOut: mdConfig.xhtmlOut,
    breaks: mdConfig.breaks,
    linkify: mdConfig.linkify,
    typographer: mdConfig.typographer,
    quotes: mdConfig.quotes,
    langPrefix: mdConfig.langPrefix,
    maxNesting: mdConfig.maxNesting
  })

  if (mdConfig.plugins !== false) {
    for (const name of PLUGIN_NAMES) {
      const setting = mdConfig.plugins?.[name]
      if (setting === false) continue
      const plugin = require(`@mdit/plugin-${name}`)[name]
      if (setting && typeof setting === 'object') {
        if (setting.enable === false) continue
        const { enable: _enable, ...opts } = setting
        md.use(plugin, opts)
      } else {
        md.use(plugin)
      }
    }
  }

  if (mdConfig.anchor !== false && mdConfig.anchor?.enable !== false) {
    const anchorPlugin = require('markdown-it-anchor')
    md.use(anchorPlugin, resolveAnchorOptions(mdConfig.anchor, anchorPlugin))
  }

  if (mdConfig.tex !== false && mdConfig.tex?.enable !== false) {
    const { delimiters = 'all', mathFence = false, allowInlineWithSpace = false } = mdConfig.tex || {}
    md.use(tex, {
      // Markdown 阶段尚未选择文章引擎，先保留 TeX 与行内/块级信息。
      delimiters,
      mathFence,
      allowInlineWithSpace,
      render: (source, display) => `<span class="math-source" data-display="${Number(display)}" data-tex="${encodeURIComponent(source)}">${escapeHTML(source)}</span>`
    })
  }

  return data => md.render(data.text)
}

// 在站点插件和脚本注册完成后选择 Markdown 渲染器。
hexo.on('ready', () => {
  const mdConfig = deepMerge(
    deepMerge(defaultConfig.markdown, hexo.theme?.config?.markdown || {}),
    hexo.config?.theme_config?.markdown || {}
  )
  const mode = mdConfig.renderer || 'auto'
  if (!['auto', 'theme', 'external'].includes(mode)) throw new Error('markdown.renderer must be auto, theme or external')
  const extensions = ['md', 'markdown']
  const existing = extensions.some(extension => hexo.extend.renderer.get(extension))
  if (mode === 'external' || (mode === 'auto' && existing)) return
  const render = createRenderer(mdConfig)
  for (const extension of extensions) hexo.extend.renderer.register(extension, 'html', render, true)
})
