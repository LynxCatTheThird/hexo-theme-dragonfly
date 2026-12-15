// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { createRequire } = require('node:module')
const { escapeHTML } = require('hexo-util')

const engineFor = (page, math) => {
  // 显式关闭优先于引擎选择；旧式 katex/mathjax 标记继续参与逐页覆盖。
  if (page.math === false) return null
  if (['katex', 'mathjax'].includes(page.math)) return page.math
  if (page.katex) return 'katex'
  if (page.mathjax) return 'mathjax'
  return math.per_page && page[math.use] !== false ? math.use : null
}

const createMathjax = config => {
  const { mathjax } = require('@mathjax/src/js/mathjax.js')
  const mathjaxRequire = createRequire(require.resolve('@mathjax/src/package.json'))
  mathjax.asyncLoad = file => {
    try {
      return Promise.resolve(mathjaxRequire(file))
    } catch {
      return Promise.resolve(require(file))
    }
  }
  const { TeX } = require('@mathjax/src/js/input/tex.js')
  const { SVG } = require('@mathjax/src/js/output/svg.js')
  const { liteAdaptor } = require('@mathjax/src/js/adaptors/liteAdaptor.js')
  const { RegisterHTMLHandler } = require('@mathjax/src/js/handlers/html.js')
  require('@mathjax/src/js/input/tex/ams/AmsConfiguration.js')
  require('@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js')
  require('@mathjax/src/js/input/tex/configmacros/ConfigMacrosConfiguration.js')
  const defaultPackages = ['base', 'ams', 'newcommand', 'configmacros']
  if (config.mhchem) {
    require('@mathjax/src/js/input/tex/mhchem/MhchemConfiguration.js')
    defaultPackages.push('mhchem')
  }
  const userPackages = Array.isArray(config.tex?.packages) ? config.tex.packages : []
  const packages = [...new Set([...defaultPackages, ...userPackages])]
  // 每个 SVG 自带字形，独立展示时无需共享字体缓存节点。
  const output = new SVG({ fontCache: 'none', ...(config.output || {}) })
  if (config.mhchem) {
    output.font.addExtension(require('@mathjax/mathjax-mhchem-font-extension/js/svg.js').MathJaxMhchemFontExtension)
  }
  const adaptor = liteAdaptor()
  return async sources => {
    const handler = RegisterHTMLHandler(adaptor)
    require('@mathjax/src/js/a11y/assistive-mml.js').AssistiveMmlHandler(handler)
    try {
      // 同一文章的公式一起处理，使编号与宏定义共享本次渲染上下文。
      const html = sources.map(({ source, display }) => `<div>${display ? '\\[' : '\\('}${escapeHTML(source)}${display ? '\\]' : '\\)'}</div>`).join('')
      const document = mathjax.document(html, {
        InputJax: new TeX({ tags: config.tags, ...config.tex, packages }),
        OutputJax: output
      })
      await document.renderPromise()
      return adaptor.childNodes(adaptor.body(document.document)).map(node => adaptor.innerHTML(node))
    } finally {
      mathjax.handlers.unregister(handler)
    }
  }
}

const renderMath = async (data, math) => {
  // 只消费内置渲染器生成的占位节点，代码字面量和外部渲染器输出保持原样。
  const pattern = /<span class="math-source" data-display="([01])" data-tex="([^"]*)">[\s\S]*?<\/span>/g
  const matches = [...data.content.matchAll(pattern)]
  if (!matches.length) return data
  const engine = engineFor(data, math)
  if (engine === 'katex') data._hasKatex = true
  const sources = matches.map(match => ({ source: decodeURIComponent(match[2]), display: match[1] === '1' }))
  let render, rendered
  if (engine === 'katex') {
    const katex = require('katex')
    if (math.katex.mhchem) require('katex/contrib/mhchem')
    render = (source, displayMode) => katex.renderToString(source, { throwOnError: false, ...math.katex.options, displayMode })
  } else if (engine === 'mathjax' && math.mathjax.render !== 'client') {
    rendered = await createMathjax(math.mathjax)(sources)
  } else {
    render = (source, display) => engine === 'mathjax'
      ? `<script type="math/tex${display ? '; mode=display' : ''}">${source.replace(/<\/script/gi, '< /script')}</script>`
      : escapeHTML((display ? '$$' : '$') + source + (display ? '$$' : '$'))
  }
  const parts = []
  let offset = 0
  for (const [index, match] of matches.entries()) {
    parts.push(data.content.slice(offset, match.index), rendered ? rendered[index] : render(sources[index].source, sources[index].display))
    offset = match.index + match[0].length
  }
  data.content = parts.join('') + data.content.slice(offset)
  return data
}

const katexClassPattern = /class=["'][^"']*\bkatex\b/

const needsKatexCss = (page, math) => {
  if (engineFor(page, math) !== 'katex') return false
  if (page.math === 'katex' || page.katex === true || page._hasKatex === true || page.encrypt === true) return true
  if (typeof page.content === 'string' && katexClassPattern.test(page.content)) return true
  if (page.posts) {
    const posts = typeof page.posts.toArray === 'function' ? page.posts.toArray() : Array.from(page.posts)
    if (posts.some(post => typeof post?.excerpt === 'string' && katexClassPattern.test(post.excerpt))) return true
  }
  return false
}

module.exports = { engineFor, renderMath, needsKatexCss }
