// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
import { escapeHtml } from '../shared/html.js'
import { renderIcon, updateIcon } from '../shared/icons.js'
import { ICON_ANGLE_DOWN, ICON_PASTE, ICON_EXPAND, ICON_COMPRESS, ICON_ANGLE_DOUBLE_DOWN } from '../shared/ui-icons.js'

const addHighlightTool = $article => {
  const highLight = GLOBAL_CONFIG.highlight
  if (!highLight) return

  const { copy: enableCopy, language: enableLang, height_limit: heightLimit, fullpage: enableFullpage, mac_style: enableMacStyle, plugin } = highLight
  const codeShrink = GLOBAL_CONFIG_SITE.code_shrink
  const isShowTool = enableCopy || enableLang || codeShrink !== undefined || enableFullpage || enableMacStyle
  const isWrappedHighlight = plugin === 'highlight.js' || plugin === 'shiki'
  const $figureHighlight = isWrappedHighlight
    ? $article.querySelectorAll('figure.highlight')
    : [...new Set(Array.from($article.querySelectorAll('pre > code[class*="language-"]')).map(code => code.parentElement))]

  if (!((isShowTool || heightLimit) && $figureHighlight.length)) return

  const highlightShrinkClass = codeShrink === true ? 'closed' : ''
  const highlightShrinkEle = codeShrink !== undefined
    ? renderIcon(ICON_ANGLE_DOWN, 'fas fa-angle-down expand', `role="button" tabindex="0" aria-label="Toggle code block" aria-expanded="${codeShrink === true ? 'false' : 'true'}"`)
    : ''
  const highlightCopyEle = enableCopy
    ? renderIcon(ICON_PASTE, 'fas fa-paste copy-button', 'role="button" tabindex="0" aria-label="Copy code"')
    : ''
  const highlightMacStyleEle = '<div class="mac-style" aria-hidden="true"><div class="mac-close"></div><div class="mac-minimize"></div><div class="mac-maximize"></div></div>'
  const highlightFullpageEle = enableFullpage
    ? renderIcon(ICON_EXPAND, 'fa-solid fa-up-right-and-down-left-from-center fullpage-button', 'role="button" tabindex="0" aria-label="Toggle fullscreen code block" aria-pressed="false"')
    : ''

  const alertInfo = (ele, text) => {
    if (!ele.isConnected) return
    const signal = dragonfly.pageSignal
    let removeTimer
    const newEle = document.createElement('div')
    newEle.className = 'copy-notice'
    newEle.setAttribute('role', 'status')
    newEle.setAttribute('aria-live', 'polite')
    newEle.textContent = text
    document.body.appendChild(newEle)

    const buttonRect = ele.getBoundingClientRect()
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop
    const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft

    // 限制提示框的水平边界。
    const halfWidth = newEle.offsetWidth / 2
    const centerLeft = buttonRect.left + scrollLeft + buttonRect.width / 2
    const finalLeft = Math.max(halfWidth + 10, Math.min(window.innerWidth - halfWidth - 10, centerLeft))

    // 按钮靠近页顶时，将提示框放在下方。
    const normalTop = buttonRect.top + scrollTop - 40
    const shouldShowBelow = buttonRect.top < 60 || normalTop < 10

    const topValue = shouldShowBelow ? buttonRect.top + scrollTop + buttonRect.height + 10 : normalTop

    newEle.style.cssText = `
  top: ${topValue + 10}px;
  left: ${finalLeft}px;
  transform: translateX(-50%);
  opacity: 0;
  transition: opacity 0.3s ease, top 0.3s ease;
`

    const frame = requestAnimationFrame(() => {
      if (signal.aborted) return
      newEle.style.opacity = '1'
      newEle.style.top = `${topValue}px`
    })

    const timer = setTimeout(() => {
      if (signal.aborted) return
      newEle.style.opacity = '0'
      newEle.style.top = `${topValue + 10}px`
      removeTimer = setTimeout(() => {
        newEle?.remove()
      }, 300)
    }, 800)
    signal.addEventListener('abort', () => { cancelAnimationFrame(frame); clearTimeout(timer); clearTimeout(removeTimer); newEle.remove() }, { once: true })
  }

  const copy = async (text, ctx) => {
    if (!navigator.clipboard?.writeText) {
      alertInfo(ctx, GLOBAL_CONFIG.copy.noSupport)
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      alertInfo(ctx, GLOBAL_CONFIG.copy.success)
    } catch (err) {
      console.error('Failed to copy: ', err)
      alertInfo(ctx, GLOBAL_CONFIG.copy.error)
    }
  }

  // 点击事件。
  const highlightCopyFn = (ele, clickEle) => {
    const $buttonParent = ele.parentNode
    $buttonParent.classList.add('copy-true')
    const preCodeSelector = isWrappedHighlight ? 'table .code pre' : 'pre code'
    const codeElement = $buttonParent.querySelector(preCodeSelector)
    if (!codeElement) return
    copy(codeElement.innerText, clickEle)
    $buttonParent.classList.remove('copy-true')
  }

  const highlightShrinkFn = (ele, clickEle) => {
    const closed = ele.classList.toggle('closed')
    clickEle?.setAttribute('aria-expanded', closed ? 'false' : 'true')
  }

  const codeFullpage = (item, clickEle) => {
    const wrapEle = item.closest('figure.highlight')
    if (!wrapEle) return
    const isFullpage = wrapEle.classList.toggle('code-fullpage')

    document.body.style.overflow = isFullpage ? 'hidden' : ''
    if (isFullpage) dragonfly.addGlobalFn('pageCleanup', () => { document.body.style.overflow = '' }, 'codeFullpage')
    updateIcon(
      clickEle,
      isFullpage ? ICON_COMPRESS : ICON_EXPAND,
      `fa-solid ${isFullpage ? 'fa-down-left-and-up-right-to-center' : 'fa-up-right-and-down-left-from-center'} fullpage-button`
    )
    clickEle.setAttribute('aria-pressed', isFullpage ? 'true' : 'false')
  }

  const highlightToolsFn = e => {
    const $target = e.target.classList
    const currentElement = e.currentTarget
    if ($target.contains('expand')) highlightShrinkFn(currentElement, e.target)
    else if ($target.contains('copy-button')) highlightCopyFn(currentElement, e.target)
    else if ($target.contains('fullpage-button')) codeFullpage(currentElement, e.target)
  }

  const highlightToolsKeyFn = e => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const cls = e.target.classList
    if (!cls.contains('expand') && !cls.contains('copy-button') && !cls.contains('fullpage-button')) return
    e.preventDefault()
    highlightToolsFn(e)
  }

  const expandCode = e => {
    const expanded = e.currentTarget.classList.toggle('expand-done')
    e.currentTarget.setAttribute('aria-expanded', expanded ? 'true' : 'false')
  }

  const expandCodeKey = e => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    expandCode(e)
  }

  if (enableFullpage) {
    dragonfly.addPageEventListener(document, 'keydown', e => {
      if (e.key !== 'Escape') return
      const activeFullpage = document.querySelector('figure.highlight.code-fullpage')
      if (!activeFullpage) return
      const btn = activeFullpage.querySelector('.fullpage-button')
      const tools = activeFullpage.querySelector('.highlight-tools')
      if (btn && tools) {
        e.preventDefault()
        codeFullpage(tools, btn)
        btn.focus()
      }
    })
  }

  // 获取隐藏状态下元素的真实高度
  const getActualHeight = item => {
    if (item.offsetHeight > 0) return item.offsetHeight

    const clone = item.cloneNode(true)

    clone.style.cssText = `
      position: absolute !important;
      visibility: hidden !important;
      display: block !important;
      left: 0 !important;
      top: 0 !important;
      pointer-events: none !important;
      z-index: -1 !important;
      margin: 0 !important;
    `

    item.parentNode.insertBefore(clone, item)
    const height = clone.offsetHeight
    clone.remove()
    return height
  }

  const createEle = (lang, item) => {
    const fragment = document.createDocumentFragment()

    if (isShowTool) {
      const hlTools = document.createElement('div')
      hlTools.className = `highlight-tools ${highlightShrinkClass}`
      hlTools.innerHTML = highlightMacStyleEle + highlightShrinkEle + lang + highlightCopyEle + highlightFullpageEle
      dragonfly.addPageEventListener(hlTools, 'click', highlightToolsFn)
      dragonfly.addPageEventListener(hlTools, 'keydown', highlightToolsKeyFn)
      fragment.appendChild(hlTools)
    }

    if (heightLimit && getActualHeight(item) > heightLimit + 30) {
      const ele = document.createElement('div')
      ele.className = 'code-expand-btn'
      ele.setAttribute('role', 'button')
      ele.setAttribute('tabindex', '0')
      ele.setAttribute('aria-label', 'Expand code block')
      ele.setAttribute('aria-expanded', 'false')
      ele.innerHTML = renderIcon(ICON_ANGLE_DOUBLE_DOWN, 'fas fa-angle-double-down')
      dragonfly.addPageEventListener(ele, 'click', expandCode)
      dragonfly.addPageEventListener(ele, 'keydown', expandCodeKey)
      fragment.appendChild(ele)
    }

    isWrappedHighlight ? item.insertBefore(fragment, item.firstChild) : item.parentNode.insertBefore(fragment, item)
  }

  $figureHighlight.forEach(item => {
    if (item.dataset.dfCodeMounted === '1') return
    item.dataset.dfCodeMounted = '1'
    let langName = ''
    if (!isWrappedHighlight) {
      dragonfly.wrap(item, 'figure', { class: 'highlight default' })
    }

    if (!enableLang) {
      createEle('', item)
      return
    }

    if (isWrappedHighlight) {
      const dataLang = item.getAttribute('data-lang')
      langName = dataLang || item.getAttribute('class').split(' ')[1]
      if (!langName || langName === 'plain' || langName === 'text' || langName === 'shiki') langName = 'Code'
    } else {
      const codeEl = item.querySelector('code')
      const langClass = codeEl ? Array.from(codeEl.classList).find(cls => cls.startsWith('language-')) : ''
      langName = langClass ? langClass.slice('language-'.length) : 'Code'
    }
    createEle(`<div class="code-lang">${escapeHtml(langName)}</div>`, item)
  })
}

const safeDecodeURI = value => {
  try {
    return decodeURI(value)
  } catch {
    return value
  }
}

const decodeFully = value => {
  let current = String(value || '')
  for (let i = 0; i < 3; i++) {
    const next = safeDecodeURI(current)
    if (next === current) break
    current = next
  }
  return current
}

const scrollFnToDo = ($article, mountSignal) => {
  const isToc = GLOBAL_CONFIG_SITE.isToc
  const isAnchor = GLOBAL_CONFIG.isAnchor

  if (!($article && (isToc || isAnchor))) return

  let $tocLink, $cardToc, autoScrollToc, $tocPercentage, isExpand, tocLinkMap

  if (isToc) {
    const $cardTocLayout = document.getElementById('card-toc')
    if (!$cardTocLayout) return
    $cardToc = $cardTocLayout.querySelector('.toc-content')
    $tocLink = $cardToc.querySelectorAll('.toc-link')
    $tocPercentage = $cardTocLayout.querySelector('.toc-percentage')
    isExpand = $cardToc.classList.contains('is-expand')
    tocLinkMap = new Map()
    $tocLink.forEach(link => {
      const raw = (link.getAttribute('href') || '').replace(/^#/, '')
      if (!raw) return
      const once = safeDecodeURI(raw)
      tocLinkMap.set(raw, link)
      tocLinkMap.set(once, link)
      tocLinkMap.set(decodeFully(once), link)
    })

    const tocItemClickFn = e => {
      const target = e.target.closest('.toc-link')
      if (!target) return

      e.preventDefault()
      const href = target.getAttribute('href')
      if (!href) return
      const raw = href.replace(/^#/, '')
      const once = safeDecodeURI(raw)
      const targetEl = document.getElementById(raw) || document.getElementById(once) || document.getElementById(decodeFully(once))
      if (targetEl) dragonfly.scrollToDest(dragonfly.getEleTop(targetEl), 300)
      if (window.innerWidth < 900) {
        $cardTocLayout.classList.remove('open')
      }
    }

    dragonfly.addPageEventListener($cardToc, 'click', tocItemClickFn, { signal: mountSignal })

    autoScrollToc = item => {
      const sidebarHeight = $cardToc.clientHeight
      const itemOffsetTop = item.offsetTop
      const itemHeight = item.clientHeight
      const scrollTop = $cardToc.scrollTop
      const offset = itemOffsetTop - scrollTop
      const middlePosition = (sidebarHeight - itemHeight) / 2

      if (offset !== middlePosition) {
        $cardToc.scrollTop = scrollTop + (offset - middlePosition)
      }
    }

    $cardToc.style.display = 'block'
  }

  const allHeaders = Array.from($article.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(ele => ele.id)
  const headers = isToc
    ? allHeaders.filter(ele => tocLinkMap.has(ele.id) || tocLinkMap.has(safeDecodeURI(ele.id)) || tocLinkMap.has(decodeFully(ele.id)))
    : allHeaders
  if (!headers.length) return

  let activeHeadingId = null
  let activeTocItem = null
  let activeParentItems = []
  let tocScrollFrame = 0
  const scheduleAutoScrollToc = target => {
    if (tocScrollFrame) cancelAnimationFrame(tocScrollFrame)
    tocScrollFrame = requestAnimationFrame(() => {
      tocScrollFrame = 0
      if (!mountSignal.aborted && target?.isConnected) autoScrollToc(target)
    })
  }

  const updateTocUI = currentId => {
    const normalizedId = currentId || ''
    if (normalizedId === activeHeadingId) return
    activeHeadingId = normalizedId

    const encodedAnchor = normalizedId ? '#' + encodeURI(decodeFully(normalizedId)) : ''
    if (isAnchor) dragonfly.updateAnchor(encodedAnchor)

    if (!isToc) return

    if (activeTocItem) activeTocItem.classList.remove('active')
    activeParentItems.forEach(i => i.classList.remove('active'))
    activeParentItems = []

    if (!normalizedId) {
      activeTocItem = null
      return
    }

    const targetLink = tocLinkMap.get(normalizedId) || tocLinkMap.get(safeDecodeURI(normalizedId)) || tocLinkMap.get(decodeFully(normalizedId))
    if (!targetLink) return

    targetLink.classList.add('active')
    activeTocItem = targetLink
    scheduleAutoScrollToc(targetLink)

    if (!isExpand) {
      let parent = targetLink.parentNode
      while (parent && parent.nodeType === 1 && !parent.matches('.toc')) {
        if (parent.matches('li')) {
          parent.classList.add('active')
          activeParentItems.push(parent)
        }
        parent = parent.parentNode
      }
    }
  }

  let winHeight = window.innerHeight
  let bottomThreshold = document.documentElement.scrollHeight - 10
  let articleTop = 0
  let articleScrollable = 1
  let headerTops = []
  let lastTocPercent = -1

  // 仅在尺寸或内容高度变化时集中测量正文与全部标题位置，避免滚动帧内触发强制同步重排。
  const updateLayoutMetrics = () => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop
    winHeight = window.innerHeight
    bottomThreshold = document.documentElement.scrollHeight - 10
    articleTop = $article.getBoundingClientRect().top + scrollTop
    articleScrollable = Math.max($article.clientHeight - winHeight, 1)
    headerTops = headers.map(el => el.getBoundingClientRect().top + scrollTop)
  }

  let articleResizeObserver = null
  if (typeof ResizeObserver === 'function') {
    articleResizeObserver = new ResizeObserver(updateLayoutMetrics)
    articleResizeObserver.observe(document.body)
  }
  dragonfly.addPageEventListener(window, 'resize', updateLayoutMetrics, { passive: true, signal: mountSignal })
  updateLayoutMetrics()

  const syncActiveHeading = () => {
    const currentTop = window.scrollY || document.documentElement.scrollTop

    if (isToc && GLOBAL_CONFIG.percent.toc && $tocPercentage) {
      const percent = Math.max(0, Math.min(100, Math.round(((currentTop - articleTop) / articleScrollable) * 100)))
      if (percent !== lastTocPercent) {
        lastTocPercent = percent
        $tocPercentage.textContent = percent
      }
    }

    if (currentTop <= 0) {
      updateTocUI('')
      return
    }
    if (currentTop + winHeight >= bottomThreshold) {
      updateTocUI(headers[headers.length - 1].id)
      return
    }

    // 避开 60px 顶栏并留出缓冲，在缓存标题坐标上二分查找最后一个已过激活线的标题，避免在滚动帧内读取 DOM 几何属性。
    const targetPos = currentTop + 100
    let lo = 0
    let hi = headerTops.length - 1
    let idx = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (headerTops[mid] <= targetPos) {
        idx = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    updateTocUI(idx >= 0 ? headers[idx].id : '')
  }

  // 目录高亮与阅读百分比按 ~120ms 节流并附尾帧兜底，让平滑滚动尽可能留在 GPU 合成线程运行。
  let tocThrottleTimer = 0
  let lastTocTick = 0
  const flushTocSync = () => {
    tocThrottleTimer = 0
    lastTocTick = performance.now()
    if (!mountSignal.aborted) syncActiveHeading()
  }
  const scrollHandler = () => {
    const elapsed = performance.now() - lastTocTick
    if (elapsed >= 120) {
      clearTimeout(tocThrottleTimer)
      flushTocSync()
    } else if (!tocThrottleTimer) {
      tocThrottleTimer = setTimeout(flushTocSync, 120 - elapsed)
    }
  }
  dragonfly.addPageEventListener(window, 'scroll', scrollHandler, { passive: true, signal: mountSignal })
  dragonfly.addPageEventListener(window, 'scrollend', () => {
    clearTimeout(tocThrottleTimer)
    flushTocSync()
  }, { passive: true, signal: mountSignal })
  syncActiveHeading()

  const disconnectObserver = () => {
    clearTimeout(tocThrottleTimer)
    tocThrottleTimer = 0
    if (tocScrollFrame) {
      cancelAnimationFrame(tocScrollFrame)
      tocScrollFrame = 0
    }
    articleResizeObserver?.disconnect()
  }
  mountSignal.addEventListener('abort', disconnectObserver, { once: true })
  dragonfly.addPageFn('pageCleanup', disconnectObserver, 'articleToc')
}

const addTableWrap = $article => {
  const $table = $article.querySelectorAll('table')
  if (!$table.length) return

  $table.forEach(item => {
    if (!item.closest('.highlight') && !item.parentElement?.classList.contains('table-wrap')) {
      dragonfly.wrap(item, 'div', { class: 'table-wrap' })
    }
  })
}

const clickFnOfTagHide = ($article, mountSignal) => {
  const hideButtons = $article.querySelectorAll('.hide-button')
  if (!hideButtons.length) return

  const handleClickOfTagHide = e => {
    const button = e.target.closest('.hide-button')
    if (!button) return
    button.classList.add('open')
    const galleries = button.nextElementSibling?.querySelectorAll('.gallery-container')
    if (galleries?.length) {
      import('./gallery.js').then(({ addJustifiedGallery }) => {
        if (button.isConnected) addJustifiedGallery(galleries)
      })
    }
  }

  dragonfly.addPageEventListener($article, 'click', handleClickOfTagHide, { signal: mountSignal })
}

const tabsFn = ($article, mountSignal) => {
  if (!$article.querySelector('.tabs')) return

  const setActiveClass = (elements, activeIndex) => {
    elements.forEach((el, index) => {
      const active = index === activeIndex
      el.classList.toggle('active', active)
      if (el.getAttribute('role') === 'tab') {
        el.setAttribute('aria-selected', active)
        el.tabIndex = active ? 0 : -1
      } else el.hidden = !active
    })
  }

  const handleClick = e => {
    const tabsRoot = e.target.closest('.tabs')
    if (!tabsRoot) return

    const navContainer = tabsRoot.firstElementChild
    const toTopContainer = tabsRoot.lastElementChild

    if (navContainer.contains(e.target)) {
      const target = e.target.closest('button')
      if (!target || target.classList.contains('active')) return

      const navItems = [...navContainer.children]
      const tabContents = [...navContainer.nextElementSibling.children]
      const indexOfButton = navItems.indexOf(target)
      setActiveClass(navItems, indexOfButton)
      navContainer.classList.remove('no-default')
      setActiveClass(tabContents, indexOfButton)
      const galleries = tabContents[indexOfButton].querySelectorAll('.gallery-container')
      if (galleries.length) import('./gallery.js').then(({ addJustifiedGallery }) => {
        if (tabsRoot.isConnected) addJustifiedGallery(galleries, true)
      })
      return
    }

    if (toTopContainer.contains(e.target) && e.target.closest('button')) {
      dragonfly.scrollToDest(dragonfly.getEleTop(tabsRoot), 300)
    }
  }

  dragonfly.addPageEventListener($article, 'click', handleClick, { signal: mountSignal })
  dragonfly.addPageEventListener($article, 'keydown', event => {
    const tab = event.target.closest('.nav-tabs > button')
    if (!tab) return
    const tabs = [...tab.parentElement.children]
    const index = tabs.indexOf(tab)
    const offsets = { ArrowLeft: -1, ArrowRight: 1, Home: -index, End: tabs.length - 1 - index }
    if (!(event.key in offsets)) return
    event.preventDefault()
    const next = tabs[(index + offsets[event.key] + tabs.length) % tabs.length]
    next.focus()
    next.click()
  }, { signal: mountSignal })
}

const spoilerFn = ($article, mountSignal) => {
  const spoilers = $article.querySelectorAll('span.spoiler')
  if (!spoilers.length) return

  spoilers.forEach(spoiler => {
    if (!spoiler.hasAttribute('tabindex') || spoiler.getAttribute('tabindex') === '-1') {
      spoiler.setAttribute('tabindex', '0')
    }
  })

  dragonfly.addPageEventListener($article, 'click', e => {
    const spoiler = e.target.closest('span.spoiler')
    if (!spoiler || !$article.contains(spoiler)) return
    if (e.target.closest('a')) return
    const selection = window.getSelection?.()
    if (selection && !selection.isCollapsed && spoiler.contains(selection.anchorNode)) return
    spoiler.classList.toggle('revealed')
  }, { signal: mountSignal })

  dragonfly.addPageEventListener($article, 'keydown', e => {
    const spoiler = e.target.closest('span.spoiler')
    if (!spoiler || e.target !== spoiler) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      spoiler.classList.toggle('revealed')
    }
  }, { signal: mountSignal })
}

const articleControllers = new WeakMap()

export const mountArticle = article => {
  articleControllers.get(article)?.abort()
  const controller = new AbortController()
  articleControllers.set(article, controller)
  const { signal } = controller
  addHighlightTool(article)
  scrollFnToDo(article, signal)
  addTableWrap(article)
  clickFnOfTagHide(article, signal)
  tabsFn(article, signal)
  spoilerFn(article, signal)
}
