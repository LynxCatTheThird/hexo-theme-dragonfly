// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
/**
 * 上游：Butterfly（Jerry 及贡献者）。
 * Chart.js 图表标签。
 * 文档：https://www.chartjs.org/
 * 用法：
 * {% chartjs [width, abreast, chartId] %}
 * <!-- chart -->
 * <!-- endchart -->
 * <!-- desc -->
 * <!-- enddesc -->
 * {% endchartjs %}
 */

'use strict'

const { escapeHTML } = require('hexo-util')

const chartjs = (args, content) => {
  if (!content) return

  const chartRegex = /<!--\s*chart\s*-->\r?\n([\w\W\s\S]*?)<!--\s*endchart\s*-->/
  const descRegex = /<!--\s*desc\s*-->\r?\n([\w\W\s\S]*?)<!--\s*enddesc\s*-->/
  const selfConfig = args.join(' ').trim()

  const [width = '', layout = false, chartId = ''] = selfConfig.split(',').map(s => s.trim())

  const chartMatch = content.match(chartRegex)
  const descMatch = content.match(descRegex)

  if (!chartMatch) {
    hexo.log.warn('chartjs tag: chart content is required!')
    return
  }

  const chartConfig = chartMatch[1] || ''
  const descContent = descMatch && descMatch[1] ? descMatch[1] : ''

  const renderedDesc = descContent ? hexo.render.renderSync({ text: descContent, engine: 'markdown' }).trim() : ''

  const descDOM = renderedDesc ? `<div class="chartjs-desc">${renderedDesc}</div>` : ''
  const abreastClass = layout && layout !== 'false' ? ' chartjs-abreast' : ''
  const widthStyle = width ? `data-width="${escapeHTML(width)}%"` : ''

  return `<div class="chartjs-container${abreastClass}" data-chartjs-id="${escapeHTML(chartId)}" ${widthStyle}>
            <pre class="chartjs-src" hidden>${escapeHTML(chartConfig)}</pre>
            ${descDOM}
          </div>`
}

hexo.extend.tag.register('chartjs', chartjs, { ends: true })
