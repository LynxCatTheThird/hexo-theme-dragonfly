// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
import { escapeHtml, safeMediaUrl } from '../shared/html.js'
import { renderIcon } from '../shared/icons.js'
import { ICON_ARROW_DOWN } from '../shared/ui-icons.js'

const loading = new WeakSet()
const indexGrids = new WeakMap()

const fetchUrl = async (url, signal) => {
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json()
  } catch (error) {
    if (!signal.aborted) console.error('Failed to fetch URL:', error)
    throw error
  }
}

const runJustifiedGallery = (container, data, config, signal) => {
  const { isButton, tabs } = config
  const limit = Math.max(1, Number(config.limit) || 20)
  const firstLimit = Math.max(1, Number(config.firstLimit) || limit)

  const dataLength = data.length
  const maxGroupKey = dataLength
    ? Math.ceil(Math.max(0, dataLength - firstLimit) / limit) + 1
    : 0

  // 图库布局参数。
  const hasResizeObserver = typeof ResizeObserver !== 'undefined'
  const igConfig = {
    gap: 5,
    isConstantSize: true,
    sizeRange: [150, 600],
    useResizeObserver: hasResizeObserver,
    observeChildren: hasResizeObserver,
    autoResize: !hasResizeObserver,
    useRecycle: false,
    useTransform: true
  }

  const ig = new InfiniteGrid.JustifiedInfiniteGrid(container, igConfig)
  let isLayoutHidden = false

  // 图片节点工具。
  const createImageItem = item => {
    const safeUrl = safeMediaUrl(item?.url, '')
    if (!safeUrl) return ''
    const alt = item.alt ? `alt="${escapeHtml(item.alt)}"` : ''
    const title = item.title ? `title="${escapeHtml(item.title)}"` : ''
    return `<div class="item">
      <img src="${escapeHtml(safeUrl)}" decoding="async" data-grid-maintained-target="true" ${alt} ${title} />
    </div>`
  }

  const getItems = (nextGroupKey, count, isFirst = false) => {
    const startIndex = isFirst ? (nextGroupKey - 1) * count : (nextGroupKey - 2) * count + firstLimit
    return data.slice(startIndex, startIndex + count).map(createImageItem).filter(Boolean)
  }

  const appendItems = (nextGroupKey, count, isFirst) => {
    if (signal.aborted || !container.isConnected) return
    ig.append(getItems(nextGroupKey, count, isFirst), nextGroupKey)
  }

  // 加载更多按钮。
  let isLoadMoreButtonShown = false
  const addLoadMoreButton = () => {
    if (isLoadMoreButtonShown) return
    isLoadMoreButtonShown = true

    const button = document.createElement('button')
    button.type = 'button'
    button.innerHTML = `<span>${escapeHtml(GLOBAL_CONFIG.infinitegrid.buttonText)}</span>${renderIcon(ICON_ARROW_DOWN, 'fa-solid fa-arrow-down', 'aria-hidden="true"')}`

    dragonfly.addPageEventListener(button, 'click', () => {
      isLoadMoreButtonShown = false
      button.remove()
      dragonfly.setLoading.add(container)
      appendItems(ig.getGroups().length + 1, limit)
    }, { once: true })

    container.insertAdjacentElement('afterend', button)
  }

  // 图片加载与布局事件。
  const handleRenderComplete = e => {
    if (signal.aborted || !container.isConnected) return
    if (tabs) {
      const parentNode = container.parentNode
      if (isLayoutHidden) {
        parentNode.style.visibility = 'visible'
      }
      if (container.offsetHeight === 0) {
        parentNode.style.visibility = 'hidden'
        isLayoutHidden = true
      }
    }

    const { updated, isResize, mounted } = e

    // 先收敛加载态与按钮，避免末组仅发生 resize 时加载骨架滞留。
    if (ig.getGroups().length >= maxGroupKey) {
      dragonfly.setLoading.remove(container)
      !tabs && ig.off('renderComplete', handleRenderComplete)
    } else if (isButton && mounted.length) {
      dragonfly.setLoading.remove(container)
      addLoadMoreButton()
    }

    if (!updated.length || !mounted.length || isResize) return

    dragonfly.loadLightbox(container.querySelectorAll('img:not(.medium-zoom-image)'))
  }

  const handleRequestAppend = dragonfly.debounce(e => {
    const nextGroupKey = (+e.groupKey || 0) + 1

    if (nextGroupKey === 1) appendItems(nextGroupKey, firstLimit, true)
    else appendItems(nextGroupKey, limit)

    if (nextGroupKey === maxGroupKey) ig.off('requestAppend', handleRequestAppend)
  }, 300)

  dragonfly.setLoading.add(container)
  ig.on('renderComplete', handleRenderComplete)

  if (isButton && dataLength) {
    appendItems(1, firstLimit, true)
  } else if (dataLength) {
    ig.on('requestAppend', handleRequestAppend)
    ig.renderItems()
  } else {
    dragonfly.setLoading.remove(container)
  }

  signal.addEventListener('abort', () => { handleRequestAppend.cancel(); ig.destroy() }, { once: true })
}

const showGalleryError = element => {
  if (element.classList.contains('loaded') || element.querySelector('.gallery-error')) return
  element.classList.add('gallery-failed')
  const errorElement = document.createElement('div')
  errorElement.className = 'gallery-error'
  errorElement.textContent = GLOBAL_CONFIG.infinitegrid.errorText || 'Failed to load gallery'
  element.appendChild(errorElement)
}

const clearGalleryError = element => {
  element.classList.remove('gallery-failed')
  element.querySelector('.gallery-error')?.remove()
}

const isNearViewport = el => {
  if (typeof IntersectionObserver !== 'function' || typeof el.getBoundingClientRect !== 'function') return true
  const rect = el.getBoundingClientRect()
  const vh = window.innerHeight || 900
  return rect.bottom >= -500 && rect.top <= vh + 500
}

const mountJustifiedGalleries = async (elements, tabs, signal) => {
  if (!elements.length || signal.aborted) return

  const initGallery = async () => {
    for (const element of elements) {
      if (signal.aborted || !element.isConnected || loading.has(element) || dragonfly.isHidden(element) || element.classList.contains('loaded')) continue
      loading.add(element)

      const config = {
        isButton: element.getAttribute('data-button') === 'true',
        limit: parseInt(element.getAttribute('data-limit'), 10),
        firstLimit: parseInt(element.getAttribute('data-first'), 10),
        tabs
      }

      const container = element.firstElementChild
      if (!container) {
        showGalleryError(element)
        loading.delete(element)
        continue
      }

      const content = container.textContent
      try {
        const data = element.getAttribute('data-type') === 'url' ? await fetchUrl(content, signal) : JSON.parse(content)
        if (signal.aborted || !element.isConnected) return
        if (!Array.isArray(data)) throw new TypeError('Gallery data must be an array')
        clearGalleryError(element)
        container.textContent = ''
        runJustifiedGallery(container, data, config, signal)
        element.classList.add('loaded')
      } catch (error) {
        if (!signal.aborted && element.isConnected) {
          console.error('Gallery data parsing failed:', error)
          showGalleryError(element)
        }
      } finally { loading.delete(element) }
    }
  }

  if (typeof InfiniteGrid === 'function') {
    await initGallery()
  } else {
    try {
      await dragonfly.getScript(GLOBAL_CONFIG.infinitegrid.js)
      await initGallery()
    } catch (error) {
      if (!signal.aborted) {
        console.error('Gallery failed to load InfiniteGrid:', error)
        elements.forEach(element => element.isConnected && !dragonfly.isHidden(element) && showGalleryError(element))
      }
    }
  }
}

const addJustifiedGallery = async (elements, tabs = false) => {
  const list = Array.from(elements)
  if (!list.length) return
  const signal = dragonfly.pageSignal

  if (tabs || typeof IntersectionObserver !== 'function') {
    return mountJustifiedGalleries(list, tabs, signal)
  }

  const immediate = []
  const deferred = []
  for (const el of list) {
    if (el.classList.contains('loaded') || isNearViewport(el)) immediate.push(el)
    else deferred.push(el)
  }

  if (deferred.length) {
    const pending = new Set(deferred)
    const observer = new IntersectionObserver(entries => {
      if (signal.aborted) {
        observer.disconnect()
        return
      }
      const hit = []
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const target = entry.target
        observer.unobserve(target)
        pending.delete(target)
        hit.push(target)
      }
      if (!pending.size) observer.disconnect()
      if (hit.length) mountJustifiedGalleries(hit, false, signal)
    }, { rootMargin: '500px 0px' })
    signal.addEventListener('abort', () => { pending.clear(); observer.disconnect() }, { once: true })
    deferred.forEach(el => observer.observe(el))
  }

  if (immediate.length) return mountJustifiedGalleries(immediate, tabs, signal)
}

const justifiedIndexPostUI = () => {
  const recentPostsElement = document.getElementById('recent-posts')
  if (!(recentPostsElement && recentPostsElement.classList.contains('masonry'))) return
  const containerElement = recentPostsElement.querySelector('.recent-post-items')
  if (!containerElement) return
  const signal = dragonfly.pageSignal
  const hasResizeObserver = typeof ResizeObserver !== 'undefined'

  const init = () => {
    if (signal.aborted || !recentPostsElement.isConnected || indexGrids.has(recentPostsElement)) return
    const masonryItem = new InfiniteGrid.MasonryInfiniteGrid(containerElement, {
      gap: { vertical: 20 },
      useTransform: true,
      useResizeObserver: hasResizeObserver,
      observeChildren: hasResizeObserver,
      autoResize: !hasResizeObserver
    })
    indexGrids.set(recentPostsElement, masonryItem)
    masonryItem.renderItems()
    signal.addEventListener('abort', () => { masonryItem.destroy(); indexGrids.delete(recentPostsElement) }, { once: true })
  }

  if (typeof InfiniteGrid === 'function') return init()
  return dragonfly.getScript(`${GLOBAL_CONFIG.infinitegrid.js}`)
    .then(init)
    .catch(err => { if (!signal.aborted) console.error('[masonry] failed to load InfiniteGrid', err) })
}

export { addJustifiedGallery, justifiedIndexPostUI }
