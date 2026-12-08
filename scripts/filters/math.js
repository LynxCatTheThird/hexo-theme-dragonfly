// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const { engineFor, renderMath, needsKatexCss } = require('../common/math')

hexo.extend.helper.register('math_engine', page => engineFor(page, hexo.theme.config.math))
hexo.extend.helper.register('needs_katex_css', page => needsKatexCss(page, hexo.theme.config.math))
hexo.extend.filter.register('after_post_render', data => renderMath(data, hexo.theme.config.math), 20)
