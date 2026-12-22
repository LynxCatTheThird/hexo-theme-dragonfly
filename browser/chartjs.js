// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
(() => {
  let lazyObserver = null
  const observedElements = new Set()

  const clearLazyObserver = () => {
    if (lazyObserver) {
      lazyObserver.disconnect()
      lazyObserver = null
    }
    observedElements.clear()
  }

  const isNearViewport = el => {
    if (typeof IntersectionObserver !== 'function' || typeof el.getBoundingClientRect !== 'function') return true
    const rect = el.getBoundingClientRect()
    const vh = window.innerHeight || 900
    return rect.bottom >= -500 && rect.top <= vh + 500
  }

  const applyThemeDefaultsConfig = (theme, config) => {
    const isDark = theme === 'dark-mode'
    const mode = isDark ? 'dark' : 'light'
    const bodyFont = getComputedStyle(document.body).fontFamily
    if (bodyFont && window.Chart.defaults.font) {
      window.Chart.defaults.font.family = bodyFont
    }
    window.Chart.defaults.color = config.font_color[mode]
    window.Chart.defaults.borderColor = config.border_color[mode]
    window.Chart.defaults.scale.ticks.backdropColor = config.scale_ticks_backdrop_color[mode]
    const tooltip = window.Chart.defaults.plugins?.tooltip
    if (tooltip) {
      tooltip.backgroundColor = isDark ? 'rgba(30, 30, 32, 0.94)' : 'rgba(255, 255, 255, 0.96)'
      tooltip.titleColor = isDark ? 'rgba(255, 255, 255, 0.92)' : 'rgba(31, 35, 40, 0.92)'
      tooltip.bodyColor = isDark ? 'rgba(255, 255, 255, 0.82)' : 'rgba(31, 35, 40, 0.8)'
      tooltip.borderColor = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.1)'
      tooltip.borderWidth = 1
      tooltip.cornerRadius = 6
      tooltip.padding = 10
    }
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

  const getRuntimeConfig = () => {
    const scriptEl = document.querySelector('script[data-dragonfly-module="chartjs_runtime"]')
    if (!scriptEl) return null
    return {
      src: scriptEl.dataset.chartjsSrc,
      config: JSON.parse(scriptEl.dataset.chartjsConfig || '{}')
    }
  }

  const mountElements = (elements, runtime) => {
    const pageSignal = dragonfly.pageSignal
    if (pageSignal.aborted || !elements.length) return
    const run = () => { if (!pageSignal.aborted) runChartJS(elements, runtime.config, pageSignal) }
    if (typeof window.Chart === 'function') {
      run()
    } else {
      dragonfly.getScript(runtime.src).then(run).catch(err => {
        if (!pageSignal.aborted) console.error('[chartjs] Failed to load runtime:', err)
      })
    }
  }

  const init = () => {
    const runtime = getRuntimeConfig()
    if (!runtime) return
    const pageSignal = dragonfly.pageSignal
    if (pageSignal.aborted) return

    const chartJSEle = [...document.querySelectorAll('#article-container .chartjs-container')]
    if (!chartJSEle.length) return

    const immediate = []
    const deferred = []
    for (const el of chartJSEle) {
      if (el.querySelector('.chartjs-wrap canvas') || isNearViewport(el)) immediate.push(el)
      else if (!observedElements.has(el)) deferred.push(el)
    }

    if (deferred.length) {
      if (!lazyObserver) {
        lazyObserver = new IntersectionObserver(entries => {
          const hit = []
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            const el = entry.target
            lazyObserver?.unobserve(el)
            observedElements.delete(el)
            hit.push(el)
          }
          if (!observedElements.size) clearLazyObserver()
          if (hit.length) mountElements(hit, runtime)
        }, { rootMargin: '500px 0px' })
      }
      deferred.forEach(el => {
        observedElements.add(el)
        lazyObserver.observe(el)
      })
    }

    if (immediate.length) mountElements(immediate, runtime)
  }

  const onThemeChange = () => {
    const runtime = getRuntimeConfig()
    if (!runtime) return
    const mounted = [...document.querySelectorAll('#article-container .chartjs-container')].filter(el => el.querySelector('.chartjs-wrap canvas'))
    if (mounted.length) mountElements(mounted, runtime)
  }

  const refresh = () => {
    dragonfly.addPageFn('themeChange', onThemeChange, 'chartjs')
    dragonfly.addPageFn('encrypt', init, 'chartjs')
    init()
  }

  const cleanup = () => {
    clearLazyObserver()
    document.querySelectorAll('.chartjs-wrap canvas').forEach(destroyChart)
  }

  dragonfly.addAppEventListener(document, 'theme:page-leave', cleanup)
  dragonfly.addAppEventListener(document, 'theme:page-load', refresh)
  dragonfly.addAppEventListener(document, 'shuoshuo:rendered', refresh)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true })
  else refresh()
})()
