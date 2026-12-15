// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
(() => {
  const applyThemeDefaultsConfig = (theme, config) => {
    const mode = theme === 'dark-mode' ? 'dark' : 'light'
    window.Chart.defaults.color = config.font_color[mode]
    window.Chart.defaults.borderColor = config.border_color[mode]
    window.Chart.defaults.scale.ticks.backdropColor = config.scale_ticks_backdrop_color[mode]
  }

  // 递归应用当前配色模式的图表参数。
  const applyThemeConfig = (obj, theme) => {
    if (typeof obj !== 'object' || obj === null) return
    for (const key of Object.keys(obj)) {
      const value = obj[key]
      if (typeof value === 'object' && value !== null) {
        if (theme in value) obj[key] = value[theme]
        else applyThemeConfig(value, theme)
      }
    }
  }

  const destroyChart = canvas => {
    const chart = canvas && window.Chart && window.Chart.getChart(canvas)
    if (chart) chart.destroy()
  }

  const runChartJS = (ele, config, pageSignal) => {
    Array.from(ele).forEach((item, index) => {
      if (pageSignal.aborted || !item.isConnected) return
      try {
        const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark-mode' : 'light-mode'
        const chartSrc = item.firstElementChild
        const chartID = item.getAttribute('data-chartjs-id') || ('chartjs-' + index)
        const width = item.getAttribute('data-width')
        const existingCanvas = item.querySelector('.chartjs-wrap canvas')

        const existingChart = existingCanvas && window.Chart.getChart(existingCanvas)
        if (existingChart && item.__chartTheme === theme && item.__chartDefinition === chartSrc.textContent) {
          existingChart.resize()
          return
        }

        if (existingCanvas) {
          destroyChart(existingCanvas)
          existingCanvas.closest('.chartjs-wrap')?.remove()
        }

        const chartDefinition = chartSrc.textContent
        const canvas = document.createElement('canvas')
        canvas.id = chartID

        const div = document.createElement('div')
        div.className = 'chartjs-wrap'
        if (width) div.style.width = width
        div.appendChild(canvas)
        chartSrc.insertAdjacentElement('afterend', div)

        const ctx = canvas.getContext('2d')
        const chartConfig = JSON.parse(chartDefinition)
        chartConfig.options = { ...(config.options || {}), ...chartConfig.options }

        applyThemeDefaultsConfig(theme, config)
        applyThemeConfig(chartConfig, theme)

        new window.Chart(ctx, chartConfig)
        item.__chartTheme = theme
        item.__chartDefinition = chartDefinition
      } catch (error) {
        console.error('[chartjs] Failed to render chart:', error)
      }
    })
  }

  const init = () => {
    const scriptEl = document.querySelector('script[data-dragonfly-module="chartjs_runtime"]')
    if (!scriptEl) return
    const src = scriptEl.dataset.chartjsSrc
    const config = JSON.parse(scriptEl.dataset.chartjsConfig || '{}')
    const pageSignal = dragonfly.pageSignal
    if (pageSignal.aborted) return

    const chartJSEle = document.querySelectorAll('#article-container .chartjs-container')
    if (!chartJSEle.length) return

    const run = () => { if (!pageSignal.aborted) runChartJS(chartJSEle, config, pageSignal) }
    if (typeof window.Chart === 'function') {
      run()
    } else {
      dragonfly.getScript(src).then(run).catch(err => {
        if (!pageSignal.aborted) console.error('[chartjs] Failed to load runtime:', err)
      })
    }
  }

  const refresh = () => {
    dragonfly.addPageFn('themeChange', init, 'chartjs')
    dragonfly.addPageFn('encrypt', init, 'chartjs')
    init()
  }

  const cleanup = () => {
    document.querySelectorAll('.chartjs-wrap canvas').forEach(destroyChart)
  }

  dragonfly.addAppEventListener(document, 'theme:page-leave', cleanup)
  dragonfly.addAppEventListener(document, 'theme:page-load', refresh)
  dragonfly.addAppEventListener(document, 'shuoshuo:rendered', refresh)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true })
  else refresh()
})()
