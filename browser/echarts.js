// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
(() => {
  const src = document.querySelector('script[data-echarts-src]').dataset.echartsSrc
  const config = JSON.parse(document.querySelector('script[data-echarts-src]').dataset.echartsConfig)
  const charts = new Map()
  let generation = 0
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

  const DRAGONFLY_DARK_THEME = 'dragonfly-dark'
  const buildDragonflyDarkTheme = fontFamily => {
    const axisCommon = {
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.24)' } },
      axisTick: { lineStyle: { color: 'rgba(255, 255, 255, 0.24)' } },
      axisLabel: { color: 'rgba(255, 255, 255, 0.68)' },
      splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.1)', type: 'dashed' } },
      splitArea: { areaStyle: { color: ['rgba(255, 255, 255, 0.02)', 'rgba(255, 255, 255, 0.05)'] } }
    }
    return {
      darkMode: true,
      backgroundColor: 'transparent',
      color: ['#6aa9ff', '#6fd6a0', '#f6c86a', '#f28b82', '#7dd3fc', '#c4a7f5', '#f4a261', '#f497b6'],
      textStyle: { color: 'rgba(255, 255, 255, 0.85)', ...(fontFamily ? { fontFamily } : {}) },
      title: {
        textStyle: { color: 'rgba(255, 255, 255, 0.9)' },
        subtextStyle: { color: 'rgba(255, 255, 255, 0.6)' }
      },
      legend: {
        textStyle: { color: 'rgba(255, 255, 255, 0.78)' },
        pageTextStyle: { color: 'rgba(255, 255, 255, 0.65)' },
        pageIconColor: 'rgba(255, 255, 255, 0.72)',
        pageIconInactiveColor: 'rgba(255, 255, 255, 0.25)'
      },
      tooltip: {
        backgroundColor: 'rgba(30, 30, 32, 0.94)',
        borderColor: 'rgba(255, 255, 255, 0.14)',
        borderWidth: 1,
        textStyle: { color: 'rgba(255, 255, 255, 0.9)' },
        axisPointer: {
          lineStyle: { color: 'rgba(255, 255, 255, 0.35)' },
          crossStyle: { color: 'rgba(255, 255, 255, 0.35)' }
        }
      },
      categoryAxis: axisCommon,
      valueAxis: axisCommon,
      logAxis: axisCommon,
      timeAxis: axisCommon,
      radar: {
        axisName: { color: 'rgba(255, 255, 255, 0.72)' },
        axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.18)' } },
        splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.12)' } },
        splitArea: { areaStyle: { color: ['rgba(255, 255, 255, 0.02)', 'rgba(255, 255, 255, 0.05)'] } }
      },
      toolbox: { iconStyle: { borderColor: 'rgba(255, 255, 255, 0.6)' } },
      dataZoom: {
        textStyle: { color: 'rgba(255, 255, 255, 0.65)' },
        borderColor: 'rgba(255, 255, 255, 0.16)',
        fillerColor: 'rgba(106, 169, 255, 0.18)'
      },
      timeline: {
        lineStyle: { color: 'rgba(255, 255, 255, 0.25)' },
        label: { color: 'rgba(255, 255, 255, 0.68)' }
      }
    }
  }

  // 递归解析单图 JSON 中的 { "light-mode": ..., "dark-mode": ... } 分模式取值。
  const resolveThemedOption = (node, modeKey) => {
    if (Array.isArray(node)) {
      let hasThemed = false
      const out = node.map(item => {
        const res = resolveThemedOption(item, modeKey)
        if (res.hasThemed) hasThemed = true
        return res.value
      })
      return { value: out, hasThemed }
    }
    if (node && typeof node === 'object') {
      if ('dark-mode' in node || 'light-mode' in node) {
        const picked = modeKey in node
          ? node[modeKey]
          : (modeKey === 'dark-mode' ? node['light-mode'] : node['dark-mode'])
        return { value: picked, hasThemed: true }
      }
      let hasThemed = false
      const out = {}
      for (const key of Object.keys(node)) {
        const res = resolveThemedOption(node[key], modeKey)
        if (res.hasThemed) hasThemed = true
        out[key] = res.value
      }
      return { value: out, hasThemed }
    }
    return { value: node, hasThemed: false }
  }

  const prepareOption = (rawOption, modeKey, bodyFont) => {
    const { value: option, hasThemed } = resolveThemedOption(rawOption, modeKey)
    if (option && typeof option === 'object') {
      if (bodyFont && !option.textStyle?.fontFamily) {
        option.textStyle = { fontFamily: bodyFont, ...(option.textStyle || {}) }
      }
      // 未显式指定 legend.top / bottom 时按 charts.echarts.legend_position 放置并避免与坐标轴/标题重叠。
      const legend = option.legend
      const grid = option.grid
      const legendPos = config.legend_position || 'bottom'
      if (legend && !Array.isArray(legend) && legend.show !== false && legend.top == null && legend.bottom == null) {
        if (legendPos === 'top') {
          const hasTitle = Boolean(option.title)
          option.legend = { top: hasTitle ? 32 : 4, ...legend }
          if (option.xAxis && hasTitle && grid && !Array.isArray(grid) && typeof grid.top === 'number' && grid.top < 68) {
            option.grid = { ...grid, top: 68 }
          }
        } else {
          option.legend = { bottom: 8, ...legend }
          if (option.xAxis && grid && !Array.isArray(grid) && typeof grid.bottom === 'number' && grid.bottom < 64) {
            option.grid = { ...grid, bottom: 64 }
          }
        }
      }
    }
    return { option, hasThemed }
  }

  const ensureBuiltinThemes = fontFamily => {
    if (typeof window.echarts?.registerTheme !== 'function') return
    if (window.echarts.__dragonflyDarkRegistered === fontFamily) return
    window.echarts.registerTheme(DRAGONFLY_DARK_THEME, buildDragonflyDarkTheme(fontFamily))
    window.echarts.__dragonflyDarkRegistered = fontFamily
  }

  // generation 同时使离页前尚未完成的异步初始化失效。
  const dispose = () => {
    generation++
    clearLazyObserver()
    charts.forEach(({ chart, observer }) => {
      observer.disconnect()
      chart.dispose()
    })
    charts.clear()
  }

  const mountElements = async elements => {
    const active = elements.filter(el => el && el.isConnected)
    if (!active.length) return
    const signal = dragonfly.pageSignal
    const current = generation
    try {
      if (typeof window.echarts?.init !== 'function') await dragonfly.getScript(src)
      if (signal.aborted || current !== generation) return
    } catch (error) {
      if (signal.aborted || current !== generation) return
      console.error('[echarts] Failed to load runtime:', error)
      active.filter(el => el.isConnected && !charts.has(el)).forEach(el => showRetry(el))
      return
    }
    const bodyFont = getComputedStyle(document.body).fontFamily || ''
    ensureBuiltinThemes(bodyFont)
    const isDark = document.documentElement.dataset.theme === 'dark'
    const modeKey = isDark ? 'dark-mode' : 'light-mode'
    const theme = config.theme[isDark ? 'dark' : 'light']

    active.forEach(el => {
      if (!el.isConnected) return
      try {
        const existing = charts.get(el)
        if (existing && existing.theme === theme && existing.modeKey === modeKey) {
          existing.chart.resize()
          return
        }
        // ECharts 6 支持 chart.setTheme 原地切换主题，保留缩放与图例交互状态。
        if (existing && !existing.chart.isDisposed() && typeof existing.chart.setTheme === 'function') {
          if (existing.theme !== theme) {
            existing.chart.setTheme(theme || 'default')
            existing.theme = theme
          }
          if (existing.hasThemed && existing.modeKey !== modeKey) {
            const { option } = prepareOption(existing.rawOption, modeKey, bodyFont)
            existing.chart.setOption(option)
          }
          existing.modeKey = modeKey
          return
        }
        const optionEl = document.getElementById(`${el.id}-option`)
        if (!optionEl) return
        const rawOption = JSON.parse(optionEl.textContent)
        const { option, hasThemed } = prepareOption(rawOption, modeKey, bodyFont)
        if (existing) {
          existing.observer.disconnect()
          existing.chart.dispose()
          charts.delete(el)
        }
        el.querySelector('.echarts-error')?.remove()
        const chart = echarts.init(el, theme, config.init_options)
        const resize = () => { if (el.isConnected && !chart.isDisposed()) chart.resize() }
        const observer = new ResizeObserver(resize)
        try { chart.setOption(option) } catch (error) { chart.dispose(); throw error }
        charts.set(el, { chart, observer, theme, modeKey, rawOption, hasThemed })
        observer.observe(el)
      } catch (error) {
        if (signal.aborted || current !== generation) return
        console.error('[echarts] Failed to render chart:', error)
        showRetry(el)
      }
    })
  }

  const init = () => {
    const elements = [...document.querySelectorAll('#article-container .echarts-container')]
    if (!elements.length) return
    const immediate = []
    const deferred = []
    for (const el of elements) {
      if (charts.has(el) || isNearViewport(el)) immediate.push(el)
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
          if (hit.length) mountElements(hit)
        }, { rootMargin: '500px 0px' })
      }
      deferred.forEach(el => {
        observedElements.add(el)
        lazyObserver.observe(el)
      })
    }
    if (immediate.length) return mountElements(immediate)
  }

  // 切深浅色时只更新已挂载图表，尚未滚动到视口的图表在挂载时自然采用新主题。
  const onThemeChange = () => {
    if (!charts.size) return
    return mountElements([...charts.keys()])
  }

  const showRetry = el => {
    if (el.querySelector('.echarts-error')) return
    const retry = document.createElement('button')
    retry.type = 'button'
    retry.className = 'echarts-error'
    retry.textContent = config.retryText
    retry.addEventListener('click', () => mountElements([el]))
    el.appendChild(retry)
  }

  const refresh = () => {
    dragonfly.addPageFn('themeChange', onThemeChange, 'echarts')
    dragonfly.addPageFn('encrypt', init, 'echarts')
    return init()
  }
  // 统一注册清理函数，切页时也能取消尚未完成的下载。
  dragonfly.addAppEventListener(document, 'theme:page-leave', dispose)
  dragonfly.addAppEventListener(document, 'theme:page-load', refresh)
  dragonfly.addAppEventListener(document, 'shuoshuo:rendered', refresh)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true })
  else refresh()
})()
