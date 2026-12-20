// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
import { renderIcon } from './shared/icons.js'
import { ICON_SEARCH } from './shared/ui-icons.js'

(() => {
  let mermaidRenderSeq = 0
  const parseViewBox = viewBox => {
    if (!viewBox) return null
    const parts = viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length !== 4 || parts.some(Number.isNaN)) return null
    return parts
  }

  const getSvgViewBox = svg => {
    const attr = parseViewBox(svg.getAttribute('viewBox'))
    if (attr) return attr

    try {
      const bbox = svg.getBBox()
      if (bbox && bbox.width && bbox.height) return [bbox.x, bbox.y, bbox.width, bbox.height]
    } catch {
      // 忽略尚不可测量的图形。
    }

    const w = Number(svg.getAttribute('width')) || 0
    const h = Number(svg.getAttribute('height')) || 0
    if (w > 0 && h > 0) return [0, 0, w, h]
    return [0, 0, 100, 100]
  }

  const setSvgViewBox = (svg, vb) => {
    svg.setAttribute('viewBox', `${vb[0]} ${vb[1]} ${vb[2]} ${vb[3]}`)
  }

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

  const getMermaidSvgs = wrap => Array.from(wrap.querySelectorAll(':scope > svg, :scope > .mermaid-svg > svg'))

  const getActiveMermaidSvg = wrap => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
    const themed = wrap.querySelector(isDark ? ':scope > .mermaid-svg-dark > svg' : ':scope > .mermaid-svg-light > svg')
    return themed || wrap.querySelector(':scope > .mermaid-svg > svg, :scope > svg')
  }

  const openSvgInNewTab = ({ source, initViewBox }) => {
    let clone = null
    if (typeof source === 'string') {
      const template = document.createElement('template')
      template.innerHTML = source.trim()
      const svg = template.content.querySelector('svg')
      if (svg) clone = svg.cloneNode(true)
    } else if (source && typeof source.cloneNode === 'function') {
      clone = source.cloneNode(true)
    }
    if (!clone) return

    if (initViewBox && initViewBox.length === 4) {
      clone.setAttribute('viewBox', initViewBox.join(' '))
    }
    if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    if (!clone.getAttribute('xmlns:xlink') && clone.innerHTML.includes('xlink:')) {
      clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink')
    }

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
    const computedBg = getComputedStyle(document.body).backgroundColor
    const bg = (computedBg && computedBg !== 'transparent' && computedBg !== 'rgba(0, 0, 0, 0)')
      ? computedBg
      : (isDark ? '#1e1e1e' : '#ffffff')
    if (!clone.style.background) clone.style.background = bg

    const svgSource = new XMLSerializer().serializeToString(clone)
    const htmlSource = `<!doctype html><html><head><meta charset="utf-8" />
      <style>
        html, body { width: 100%; height: 100%; margin: 0; display: flex; align-items: center; justify-content: center; background: ${bg}; }
        svg { max-width: 100%; max-height: 100%; height: auto; width: auto; }
      </style>
      </head><body>${svgSource}</body></html>`
    const blob = new Blob([htmlSource], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  const attachMermaidViewerButton = wrap => {
    let btn = wrap.querySelector(':scope > .mermaid-open-btn')
    if (!btn) {
      btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'mermaid-open-btn'
      wrap.appendChild(btn)
    }

    btn.innerHTML = renderIcon(ICON_SEARCH, 'fas fa-search fa-fw', 'aria-hidden="true"')

    if (!btn.__mermaidViewerBound) {
      btn.addEventListener('click', e => {
        e.preventDefault()
        e.stopPropagation()
        if (wrap.dataset.mermaidSsr === '1') {
          const activeSvg = getActiveMermaidSvg(wrap)
          if (!activeSvg) return
          openSvgInNewTab({ source: activeSvg, initViewBox: activeSvg.__mermaidInitViewBox || getSvgViewBox(activeSvg) })
          return
        }
        const svg = wrap.__mermaidOriginalSvg || getActiveMermaidSvg(wrap)
        if (!svg) return
        openSvgInNewTab({ source: svg, initViewBox: wrap.__mermaidInitViewBox })
      })
      btn.__mermaidViewerBound = true
    }
  }

  const zoomAtPoint = (vb, factor, px, py) => {
    const w = vb[2] * factor
    const h = vb[3] * factor
    const nx = px - (px - vb[0]) * factor
    const ny = py - (py - vb[1]) * factor
    return [nx, ny, w, h]
  }

  const bindSvgGestures = (wrap, svg, ac) => {
    const initVb = svg.__mermaidInitViewBox || getSvgViewBox(svg)
    svg.__mermaidInitViewBox = initVb
    let curVb = initVb.slice()
    wrap.__mermaidInitViewBox = initVb
    wrap.__mermaidCurViewBox = curVb
    setSvgViewBox(svg, initVb)
    svg.style.touchAction = 'none'

    let cachedRect = svg.getBoundingClientRect()
    let rectDirty = false
    const markRectDirty = () => { rectDirty = true }
    window.addEventListener('resize', markRectDirty, { signal: ac.signal })
    window.addEventListener('scroll', markRectDirty, { signal: ac.signal, capture: true, passive: true })
    const getRect = () => {
      if (rectDirty || !cachedRect.width || !cachedRect.height) {
        cachedRect = svg.getBoundingClientRect()
        rectDirty = false
      }
      return cachedRect
    }

    const minW = initVb[2] * 0.1
    const maxW = initVb[2] * 10
    const minH = initVb[3] * 0.1
    const maxH = initVb[3] * 10
    const clampVb = vb => {
      const out = vb.slice()
      out[2] = clamp(out[2], minW, maxW)
      out[3] = clamp(out[3], minH, maxH)
      return out
    }

    let pendingVb = null
    let rafId = null
    ac.signal.addEventListener('abort', () => {
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
    }, { once: true })

    const applyVb = () => {
      if (pendingVb) {
        curVb = pendingVb
        wrap.__mermaidCurViewBox = curVb
        setSvgViewBox(svg, curVb)
        pendingVb = null
      }
      rafId = null
      wrap.__mermaidRafId = null
    }
    const setCurVb = vb => {
      pendingVb = clampVb(vb)
      if (!rafId) {
        rafId = requestAnimationFrame(applyVb)
        wrap.__mermaidRafId = rafId
      }
    }

    const state = {
      pointers: new Map(),
      startVb: null,
      startDist: 0,
      lastPointerX: 0,
      lastPointerY: 0
    }

    const onPointerDown = e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      svg.setPointerCapture(e.pointerId)
      state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (state.pointers.size === 1) {
        state.startVb = curVb.slice()
        state.lastPointerX = e.clientX
        state.lastPointerY = e.clientY
      } else if (state.pointers.size === 2) {
        const pts = [...state.pointers.values()]
        state.startDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        state.startVb = curVb.slice()
      }
    }

    const onPointerMove = e => {
      if (!state.pointers.has(e.pointerId)) return
      state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const rect = getRect()
      if (!rect.width || !rect.height) return
      if (state.pointers.size === 1 && state.startVb) {
        const p = state.pointers.values().next().value
        const dx = (p.x - state.lastPointerX) * (curVb[2] / rect.width)
        const dy = (p.y - state.lastPointerY) * (curVb[3] / rect.height)
        state.lastPointerX = p.x
        state.lastPointerY = p.y
        setCurVb([curVb[0] - dx, curVb[1] - dy, curVb[2], curVb[3]])
        return
      }
      if (state.pointers.size === 2 && state.startVb && state.startDist > 0) {
        const pts = [...state.pointers.values()]
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        if (!dist) return
        const factor = state.startDist / dist
        const cx = (pts[0].x + pts[1].x) / 2
        const cy = (pts[0].y + pts[1].y) / 2
        const px = curVb[0] + (cx - rect.left) * (curVb[2] / rect.width)
        const py = curVb[1] + (cy - rect.top) * (curVb[3] / rect.height)
        setCurVb(zoomAtPoint(state.startVb, factor, px, py))
      }
    }

    const onPointerUpOrCancel = e => {
      if (svg.hasPointerCapture && svg.hasPointerCapture(e.pointerId)) {
        svg.releasePointerCapture(e.pointerId)
      }
      state.pointers.delete(e.pointerId)
      if (state.pointers.size === 0) {
        state.startVb = null
        state.startDist = 0
      } else if (state.pointers.size === 1) {
        const p = state.pointers.values().next().value
        state.lastPointerX = p.x
        state.lastPointerY = p.y
      }
    }

    const onWheel = e => {
      e.preventDefault()
      e.stopPropagation()
      let delta = e.deltaY
      if (e.deltaMode === 1) delta *= 16
      else if (e.deltaMode === 2) delta *= 400

      const zoomFactor = Math.pow(1.001, delta)
      const rect = getRect()
      if (!rect.width || !rect.height) return
      const px = curVb[0] + (e.clientX - rect.left) * (curVb[2] / rect.width)
      const py = curVb[1] + (e.clientY - rect.top) * (curVb[3] / rect.height)
      setCurVb(zoomAtPoint(curVb, zoomFactor, px, py))
    }

    const onDblClick = () => {
      setCurVb(initVb)
    }

    svg.addEventListener('pointerdown', onPointerDown, { signal: ac.signal })
    svg.addEventListener('pointermove', onPointerMove, { signal: ac.signal })
    svg.addEventListener('pointerup', onPointerUpOrCancel, { signal: ac.signal })
    svg.addEventListener('pointercancel', onPointerUpOrCancel, { signal: ac.signal })
    svg.addEventListener('wheel', onWheel, { passive: false, signal: ac.signal })
    svg.addEventListener('dblclick', onDblClick, { signal: ac.signal })
  }

  const initMermaidGestures = (wrap, pageSignal) => {
    if (wrap.__mermaidAbortController) {
      wrap.__mermaidAbortController.abort()
      if (wrap.__mermaidRafId) cancelAnimationFrame(wrap.__mermaidRafId)
    }
    const ac = new AbortController()
    pageSignal.addEventListener('abort', () => {
      ac.abort()
      if (wrap.__mermaidRafId) cancelAnimationFrame(wrap.__mermaidRafId)
    }, { once: true })
    wrap.__mermaidAbortController = ac

    const svgs = getMermaidSvgs(wrap)
    if (!svgs.length) return
    svgs.forEach(svg => bindSvgGestures(wrap, svg, ac))
  }

  const enhanceSsrMermaid = (items, config, pageSignal) => {
    items.forEach(item => {
      if (pageSignal.aborted || !item.isConnected) return
      const alreadyBound = item.__mermaidSsrBound &&
        (!config.zoom_pan || (item.__mermaidAbortController && !item.__mermaidAbortController.signal.aborted))
      if (!alreadyBound) {
        if (config.zoom_pan) initMermaidGestures(item, pageSignal)
        item.__mermaidSsrBound = true
      }
      if (config.open_in_new_tab) attachMermaidViewerButton(item)
    })
  }

  const codeToMermaid = $article => {
    const codeMermaidEle = $article.querySelectorAll('pre > code.mermaid, pre > code.language-mermaid')
    if (!codeMermaidEle.length) return
    codeMermaidEle.forEach(ele => {
      const preEle = document.createElement('pre')
      preEle.className = 'mermaid-src'
      preEle.hidden = true
      preEle.textContent = ele.textContent
      const newEle = document.createElement('div')
      newEle.className = 'mermaid-wrap'
      newEle.appendChild(preEle)
      ele.parentNode.replaceWith(newEle)
    })
  }

  let deferredObserver = null
  const clearDeferredObserver = () => {
    if (deferredObserver) {
      deferredObserver.disconnect()
      deferredObserver = null
    }
  }

  const renderSingleMermaid = async (item, index, theme, config, pageSignal) => {
    if (pageSignal.aborted || !item.isConnected) return
    const mermaidSrc = item.querySelector(':scope > .mermaid-src')
    if (!mermaidSrc) return
    const renderKey = JSON.stringify([theme, mermaidSrc.dataset.config, mermaidSrc.textContent])
    if (item.__mermaidRenderKey === renderKey && (getActiveMermaidSvg(item) || item.__mermaidPending)) return
    item.__mermaidRenderKey = renderKey
    item.__mermaidPending = true
    const renderId = item.__mermaidRenderId = (item.__mermaidRenderId || 0) + 1

    if (item.__mermaidAbortController) {
      item.__mermaidAbortController.abort()
    }
    item.querySelector(':scope > svg')?.remove()
    item.querySelector(':scope > .mermaid-error')?.remove()

    let blockConfig = {}
    try {
      const parsed = mermaidSrc.dataset.config ? JSON.parse(mermaidSrc.dataset.config) : {}
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) blockConfig = parsed
    } catch (e) {
      console.warn('[mermaid] failed to parse dataset.config:', e)
    }
    if (!blockConfig.theme) blockConfig.theme = theme

    const rawSource = mermaidSrc.textContent
    const mermaidID = `mermaid-${++mermaidRenderSeq}`

    const renderMermaid = svg => {
      if (pageSignal.aborted || !item.isConnected || item.__mermaidRenderId !== renderId) return
      item.__mermaidPending = false
      mermaidSrc.insertAdjacentHTML('afterend', svg)
      if (config.zoom_pan) initMermaidGestures(item, pageSignal)
      item.__mermaidOriginalSvg = svg
      if (config.open_in_new_tab) attachMermaidViewerButton(item)
    }

    const handleError = err => {
      if (pageSignal.aborted || !item.isConnected || item.__mermaidRenderId !== renderId) return
      item.__mermaidPending = false
      console.error(`[mermaid] render failed for block #${index}:`, err)
      const errorEl = document.createElement('div')
      errorEl.className = 'mermaid-error'
      errorEl.textContent = `Mermaid render error: ${err.message || err}`
      mermaidSrc.insertAdjacentElement('afterend', errorEl)
    }

    try {
      // Mermaid v13 通过第三参数 { config } 传递单块配置；若自定义 CDN 回退到 v11/v12 则回退至 %%{init}%% 指令。
      const useV13Options = typeof window.mermaid?.createMermaid === 'function' || window.mermaid?.mermaidAPI == null
      const renderFn = useV13Options
        ? window.mermaid.render(mermaidID, rawSource, { config: blockConfig })
        : window.mermaid.render(mermaidID, `%%{init: ${JSON.stringify(blockConfig)}}%%\n${rawSource}`)
      if (typeof renderFn === 'string') {
        renderMermaid(renderFn)
      } else {
        const result = await renderFn
        renderMermaid(result.svg)
      }
    } catch (err) {
      handleError(err)
    }
  }

  const runMermaid = async (ele, config, pageSignal, { deferOffscreen = false } = {}) => {
    if (window.mermaidInitialized !== true) {
      window.mermaid.initialize({ ...(config.options || {}), startOnLoad: false })
      window.mermaidInitialized = true
    }
    clearDeferredObserver()
    const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? config.theme.dark : config.theme.light
    const viewportH = window.innerHeight || 900
    const items = Array.from(ele).map((item, index) => {
      const rect = item.getBoundingClientRect()
      const inView = rect.bottom >= -300 && rect.top <= viewportH + 300
      return { item, index, inView }
    })
    items.sort((a, b) => Number(b.inView) - Number(a.inView) || a.index - b.index)

    const immediate = deferOffscreen && typeof IntersectionObserver === 'function'
      ? items.filter(entry => entry.inView)
      : items
    const deferred = deferOffscreen && typeof IntersectionObserver === 'function'
      ? items.filter(entry => !entry.inView)
      : []

    if (deferred.length) {
      const indexMap = new Map(deferred.map(entry => [entry.item, entry.index]))
      const observer = new IntersectionObserver(entries => {
        if (pageSignal.aborted) {
          observer.disconnect()
          return
        }
        const curTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? config.theme.dark : config.theme.light
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const target = entry.target
          observer.unobserve(target)
          const idx = indexMap.get(target) ?? 0
          indexMap.delete(target)
          renderSingleMermaid(target, idx, curTheme, config, pageSignal)
        }
        if (indexMap.size === 0) observer.disconnect()
      }, { rootMargin: '300px 0px' })
      deferredObserver = observer
      pageSignal.addEventListener('abort', clearDeferredObserver, { once: true })
      deferred.forEach(entry => observer.observe(entry.item))
    }

    for (let pos = 0; pos < immediate.length; pos++) {
      const { item, index } = immediate[pos]
      await renderSingleMermaid(item, index, theme, config, pageSignal)
      if (immediate.length > 1 && pos < immediate.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 0))
      }
    }
  }

  const init = (options = {}) => {
    const scriptEl = document.querySelector('script[data-dragonfly-module="mermaid_runtime"]')
    if (!scriptEl) return
    const src = scriptEl.dataset.mermaidSrc
    const config = JSON.parse(scriptEl.dataset.mermaidConfig || '{}')
    const $article = document.getElementById('article-container')
    if (!$article) return
    const pageSignal = dragonfly.pageSignal

    if (config.code_write) codeToMermaid($article)
    const allItems = Array.from($article.querySelectorAll('.mermaid-wrap'))
    if (!allItems.length) return

    const ssrItems = allItems.filter(item => item.dataset.mermaidSsr === '1')
    const clientItems = allItems.filter(item => item.dataset.mermaidSsr !== '1' && item.querySelector(':scope > .mermaid-src'))

    if (ssrItems.length) enhanceSsrMermaid(ssrItems, config, pageSignal)
    if (!clientItems.length) return

    const runMermaidFn = () => { if (!pageSignal.aborted) runMermaid(clientItems, config, pageSignal, options) }
    if (typeof window.mermaid?.render === 'function') {
      runMermaidFn()
    } else {
      dragonfly.getScript(src).then(runMermaidFn).catch(err => {
        if (!pageSignal.aborted) console.error('[mermaid] Failed to load runtime:', err)
      })
    }
  }

  const onThemeChange = () => init({ deferOffscreen: true })

  const refresh = () => {
    dragonfly.addPageFn('themeChange', onThemeChange, 'mermaid')
    dragonfly.addPageFn('encrypt', init, 'mermaid')
    init()
  }

  const cleanup = () => {
    clearDeferredObserver()
    document.querySelectorAll('.mermaid-wrap').forEach(item => item.__mermaidAbortController?.abort())
  }

  dragonfly.addAppEventListener(document, 'theme:page-leave', cleanup)
  dragonfly.addAppEventListener(document, 'theme:page-load', refresh)
  dragonfly.addAppEventListener(document, 'shuoshuo:rendered', refresh)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true })
  else refresh()
})()
