// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const { compileStyles } = require('../common/styles')

hexo.extend.generator.register('dragonfly_styles', () => {
  const { css, warnings } = compileStyles({
    hexoConfig: hexo.config,
    themeConfig: hexo.theme.config
  })
  for (const warning of warnings) {
    hexo.log.warn(`[styles] ${warning.text}`)
  }
  return {
    path: 'css/index.css',
    data: css
  }
})
