// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
import { addRuntime, addLastPushDate, relativeDate, addPostOutdateNotice } from './dates.js'
import { renderIcon } from './shared/icons.js'
import { ICON_SIGN_OUT } from './shared/ui-icons.js'

document.addEventListener('DOMContentLoaded', () => {
  let headerContentWidth, $nav
  let mobileSidebarOpen = false

  // 右侧阅读进度。
  let goUpElement = null
  let scrollPercentElement = null

  const adjustMenu = init => {
    if (init) {
      const blogInfo = document.querySelector('#blog-info > a')
      const menus = document.getElementById('menus')
      const blogInfoWidth = blogInfo ? Array.from(blogInfo.children).reduce((w, i) => w + i.offsetWidth, 0) : 0
      const menusWidth = menus ? Array.from(menus.children).reduce((w, i) => w + i.offsetWidth, 0) : 0
      headerContentWidth = blogInfoWidth + menusWidth
      $nav = document.getElementById('nav')
    }
    if (!$nav) return
    const hideMenuIndex = window.innerWidth <= 768 || headerContentWidth > $nav.offsetWidth - 120
    $nav.classList.toggle('hide-menu', hideMenuIndex)
  }

  // 初始化页头：先加 .show 再测宽度，避免触发 opacity 0 -> 1 的过渡闪烁。
  const initAdjust = () => {
    $nav = document.getElementById('nav')
    $nav?.classList.add('show')
    adjustMenu(true)
  }

  // 移动端侧栏菜单。
  const syncToggleMenuExpanded = expanded => {
    const btn = document.querySelector('#toggle-menu button')
    if (btn) btn.setAttribute('aria-expanded', expanded ? 'true' : 'false')
  }
  const sidebarFn = {
    open: () => {
      dragonfly.overflowPaddingR.add()
      dragonfly.animateIn(document.getElementById('menu-mask'), 'to_show 0.5s')
      const sidebarMenus = document.getElementById('sidebar-menus')
      sidebarMenus?.classList.add('open')
      sidebarMenus?.setAttribute('aria-hidden', 'false')
      syncToggleMenuExpanded(true)
      mobileSidebarOpen = true
    },
    close: (restoreFocus = false) => {
      dragonfly.overflowPaddingR.remove()
      dragonfly.animateOut(document.getElementById('menu-mask'), 'to_hide 0.5s')
      const sidebarMenus = document.getElementById('sidebar-menus')
      sidebarMenus?.classList.remove('open')
      sidebarMenus?.setAttribute('aria-hidden', 'true')
      syncToggleMenuExpanded(false)
      mobileSidebarOpen = false
      if (restoreFocus) document.querySelector('#toggle-menu button')?.focus()
    }
  }

  const scrollFn = (isSwup = false) => {
    const $rightside = document.getElementById('rightside')
    let initTop = window.scrollY || document.documentElement.scrollTop
    const $header = document.getElementById('page-header')
    const $sticky = document.querySelector('#aside-content .sticky_layout')
    const isFixedNav = Boolean($header?.classList.contains('fixed'))
    const isShowPercent = GLOBAL_CONFIG.percent.rightside
    let isShortDoc = false
    let docScrollable = 1
    let lastScrollPercent = -1
    let lastShowPercent = null
    let navFixed = Boolean($header?.classList.contains('nav-fixed'))
    let rightsideShown = Boolean($rightside?.classList.contains('rightside-show'))
    let navVisible = Boolean($header?.classList.contains('nav-visible'))
    let flag = ''

    const setNavFixed = active => {
      if (navFixed === active) return
      navFixed = active
      $header?.classList.toggle('nav-fixed', active)
    }

    const setRightsideShown = active => {
      if (rightsideShown === active) return
      rightsideShown = active
      $rightside?.classList.toggle('rightside-show', active)
    }

    const setNavVisible = visible => {
      if (navVisible === visible) return
      navVisible = visible
      $header?.classList.toggle('nav-visible', visible)
      if (!isFixedNav) $sticky?.classList.toggle('nav-visible', visible)
    }

    let percentTimer = 0
    let lastPercentTick = 0
    const flushRightsidePercent = () => {
      percentTimer = 0
      lastPercentTick = performance.now()
      if (!goUpElement || !scrollPercentElement) return
      const currentTop = window.scrollY || document.documentElement.scrollTop
      const scrollPercent = Math.max(0, Math.min(100, Math.round((currentTop / docScrollable) * 100)))
      const showPercent = scrollPercent < 95
      if (showPercent !== lastShowPercent) {
        lastShowPercent = showPercent
        goUpElement.classList.toggle('show-percent', showPercent)
      }
      if (showPercent && scrollPercent !== lastScrollPercent) {
        lastScrollPercent = scrollPercent
        scrollPercentElement.textContent = scrollPercent
      }
    }

    // 滚动百分比按 ~120ms 节流并附尾帧兜底，避免平滑滚动期间每帧写 DOM 抢占合成线程。
    const scheduleRightsidePercent = immediate => {
      if (!goUpElement || !scrollPercentElement) return
      if (immediate) {
        clearTimeout(percentTimer)
        flushRightsidePercent()
        return
      }
      const elapsed = performance.now() - lastPercentTick
      if (elapsed >= 120) {
        clearTimeout(percentTimer)
        flushRightsidePercent()
      } else if (!percentTimer) {
        percentTimer = setTimeout(flushRightsidePercent, 120 - elapsed)
      }
    }

    dragonfly.pageSignal.addEventListener('abort', () => { clearTimeout(percentTimer); percentTimer = 0 }, { once: true })

    const syncScrollUI = isInitial => {
      if (isShortDoc) return

      const currentTop = window.scrollY || document.documentElement.scrollTop
      const delta = currentTop - initTop
      initTop = currentTop
      if (currentTop > 56) {
        if (flag === '') {
          setNavFixed(true)
          setRightsideShown(true)
        }

        if (isInitial) {
          // 初始加载、刷新或恢复滚动位置时停留在页面中部，不主动弹出漂浮顶栏，仅在真正上滚时显示。
          setNavVisible(false)
          flag = 'down'
        } else if (delta > 0) {
          if (flag !== 'down') {
            setNavVisible(false)
            flag = 'down'
          }
        } else if (delta < 0 && flag !== 'up') {
          setNavVisible(true)
          flag = 'up'
        }
      } else {
        flag = ''
        // 兼容高分屏小数 scrollY（如 0.5px）以及在顶部 56px 内初次挂载或向下滚的情况，避免顶栏滞留漂浮。
        if (currentTop <= 2 || isInitial || delta > 0) {
          setNavFixed(false)
          setNavVisible(false)
        }
        setRightsideShown(false)
      }

      isShowPercent && scheduleRightsidePercent(isInitial)
    }

    // 仅在文档尺寸变化时重测高度，避免滚动帧反复触发同步重排。
    const measureDocHeight = () => {
      const wasShort = isShortDoc
      const winHeight = window.innerHeight
      const docHeight = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)
      docScrollable = Math.max(docHeight - winHeight, 1)
      isShortDoc = document.body.scrollHeight <= winHeight + 56
      if (isShortDoc) {
        flag = ''
        setRightsideShown(true)
        setNavFixed(false)
        setNavVisible(false)
      } else if (wasShort) {
        syncScrollUI(true)
      }
    }

    const scrollTask = dragonfly.rafThrottle(() => syncScrollUI(false))
    const bindScroll = () => {
      dragonfly.addPageEventListener(window, 'scroll', scrollTask, { passive: true })
    }
    measureDocHeight()
    if (isSwup) {
      // Swup 在 content:replace 后才重置或恢复滚动条位置，等 page:view 再同步页头与绑定滚动监听。
      dragonfly.addPageEventListener(document, 'theme:page-load', () => {
        initTop = window.scrollY || document.documentElement.scrollTop
        measureDocHeight()
        syncScrollUI(true)
        bindScroll()
      }, { once: true })
    } else {
      syncScrollUI(true)
      bindScroll()
    }
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measureDocHeight)
      observer.observe(document.body)
      dragonfly.pageSignal.addEventListener('abort', () => observer.disconnect(), { once: true })
    }
    dragonfly.addPageEventListener(window, 'resize', measureDocHeight, { passive: true })
  }

  let themeChangeFrame = 0
  const handleThemeChange = mode => {
    if (themeChangeFrame) cancelAnimationFrame(themeChangeFrame)
    themeChangeFrame = requestAnimationFrame(() => {
      themeChangeFrame = 0
      const globalFn = window.globalFn || {}
      const themeChange = globalFn.themeChange
      if (!themeChange) return

      Object.keys(themeChange).forEach(key => {
        const fn = themeChange[key]
        if (typeof fn !== 'function') return

        fn(mode)
      })
    })
  }

  const rightSideFn = {
    readmode: () => { // 阅读模式。
      if (document.querySelector('.exit-readmode')) return
      const $body = document.body
      const newEle = document.createElement('button')

      const exitReadMode = () => {
        $body.classList.remove('read-mode')
        newEle.remove()
        newEle.removeEventListener('click', exitReadMode)
      }

      $body.classList.add('read-mode')
      newEle.type = 'button'
      newEle.className = 'exit-readmode'
      newEle.setAttribute('aria-label', 'Exit read mode')
      newEle.innerHTML = renderIcon(ICON_SIGN_OUT, 'fas fa-sign-out-alt')
      newEle.addEventListener('click', exitReadMode)
      $body.appendChild(newEle)
      dragonfly.addGlobalFn('pageCleanup', exitReadMode, 'exitReadMode')
    },
    darkmode: (_, __, event) => { // 切换浅色与深色模式。
      const willChangeMode = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
      dragonfly.saveToLocal.set('theme', willChangeMode, 2)
      let ready
      if (typeof dragonfly.switchTheme === 'function') {
        ready = dragonfly.switchTheme(willChangeMode, event)
      } else {
        if (willChangeMode === 'dark') dragonfly.activateDarkMode()
        else dragonfly.activateLightMode()
        ready = Promise.resolve()
      }
      Promise.resolve(ready).then(() => handleThemeChange(willChangeMode))
    },
    'rightside-config': (item, target) => { // 展开或收起工具栏按钮。
      const hideLayout = item.firstElementChild
      if (hideLayout.classList.contains('show')) {
        hideLayout.classList.add('status')
        setTimeout(() => {
          hideLayout.classList.remove('status')
        }, 300)
      }

      const expanded = hideLayout.classList.toggle('show')
      target?.setAttribute('aria-expanded', expanded ? 'true' : 'false')
    },
    'go-up': () => { // 返回顶部。
      dragonfly.scrollToDest(0, 500)
    },
    'hide-aside-btn': () => { // 切换侧栏可见性。
      const $htmlDom = document.documentElement.classList
      const saveStatus = $htmlDom.contains('hide-aside') ? 'show' : 'hide'
      dragonfly.saveToLocal.set('aside-status', saveStatus, 2)
      $htmlDom.toggle('hide-aside')
    },
    'mobile-toc-button': (p, item) => { // 显示移动端目录。
      const tocEle = document.getElementById('card-toc')
      if (!tocEle) return
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        tocEle.style.cssText = ''
        const open = tocEle.classList.toggle('open')
        item?.setAttribute('aria-expanded', open ? 'true' : 'false')
        return
      }
      tocEle.style.transition = 'transform 0.3s ease-in-out'

      const tocEleHeight = tocEle.clientHeight
      const btData = item.getBoundingClientRect()

      const tocEleBottom = window.innerHeight - btData.bottom - 30
      if (tocEleHeight > tocEleBottom) {
        tocEle.style.transformOrigin = `right ${tocEleHeight - tocEleBottom - btData.height / 2}px`
      }

      const open = tocEle.classList.toggle('open')
      item?.setAttribute('aria-expanded', open ? 'true' : 'false')
      tocEle.addEventListener('transitionend', () => {
        tocEle.style.cssText = ''
      }, { once: true })
    },
  }

  dragonfly.addAppEventListener(document.getElementById('rightside'), 'click', e => {
    const $target = e.target.closest('[id]')
    if ($target && rightSideFn[$target.id]) {
      rightSideFn[$target.id](e.currentTarget, $target, e)
    }
  })

  const clickFnOfSubMenu = () => {
    const toggleGroup = target => {
      const hidden = target.classList.toggle('hide')
      target.setAttribute('aria-expanded', hidden ? 'false' : 'true')
    }
    const handleClickOfSubMenu = e => {
      const target = e.target.closest('.site-page.group')
      if (!target) return
      toggleGroup(target)
    }
    const handleKeyOfSubMenu = e => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      const target = e.target.closest('.site-page.group')
      if (!target) return
      e.preventDefault()
      toggleGroup(target)
    }

    const menusItems = document.querySelector('#sidebar-menus .menus_items')
    if (menusItems) {
      dragonfly.addAppEventListener(menusItems, 'click', handleClickOfSubMenu)
      dragonfly.addAppEventListener(menusItems, 'keydown', handleKeyOfSubMenu)
    }
  }

  const openMobileMenu = () => {
    const toggleMenu = document.getElementById('toggle-menu')
    if (!toggleMenu) return
    dragonfly.addPageEventListener(toggleMenu, 'click', () => { sidebarFn.open() })
  }

  const toggleCardCategory = () => {
    const cardCategory = document.querySelector('#aside-cat-list.expandBtn')
    if (!cardCategory) return

    const handleToggleBtn = e => {
      const target = e.target
      if (target.nodeName === 'I') {
        e.preventDefault()
        target.parentNode.classList.toggle('expand')
      }
    }
    dragonfly.addPageEventListener(cardCategory, 'click', handleToggleBtn, true)
  }

  const unRefreshFn = () => {
    const resizeHandler = dragonfly.rafThrottle(() => {
      adjustMenu(false)
      if (mobileSidebarOpen && dragonfly.isHidden(document.getElementById('toggle-menu'))) {
        sidebarFn.close()
      }
    })
    dragonfly.addAppEventListener(window, 'resize', resizeHandler, { passive: true })

    const menuMask = document.getElementById('menu-mask')
    menuMask && dragonfly.addAppEventListener(menuMask, 'click', () => { sidebarFn.close() })
    dragonfly.addAppEventListener(document, 'keydown', e => {
      if (e.key !== 'Escape') return
      if (mobileSidebarOpen) {
        e.preventDefault()
        sidebarFn.close(true)
        return
      }
      const tocEle = document.getElementById('card-toc')
      if (tocEle?.classList.contains('open')) {
        e.preventDefault()
        tocEle.classList.remove('open')
        const tocBtn = document.getElementById('mobile-toc-button')
        tocBtn?.setAttribute('aria-expanded', 'false')
        tocBtn?.focus()
        return
      }
      if (document.body.classList.contains('read-mode')) {
        const exitBtn = document.querySelector('.exit-readmode')
        if (exitBtn) {
          e.preventDefault()
          exitBtn.click()
          document.getElementById('readmode')?.focus()
        }
      }
    })
    dragonfly.addAppEventListener(document, 'theme:page-leave', () => {
      if (mobileSidebarOpen) sidebarFn.close()
    })

    clickFnOfSubMenu()

    // 防止 encrypt_runtime 尚未加载完成时用户提前回车触发原生表单刷新，加载后自动补发。
    dragonfly.addAppEventListener(document, 'submit', event => {
      const box = event.target?.closest?.('.df-encrypt-box')
      if (box && !box.__dfEncryptMounted) {
        event.preventDefault()
        box.__dfPendingSubmit = true
      }
    })

    // 搜索模块默认按需延迟加载：仅在用户悬停/聚焦/点击搜索按钮或按 Ctrl+K / `/` 时再拉取搜索脚本。
    const findSearchScript = () => document.querySelector('script[data-dragonfly-module="minisearch"], script[data-dragonfly-module="fuse"], script[data-dragonfly-module="pagefind"]')
    let searchModulePromise = null
    const ensureSearchModule = () => {
      if (typeof window.__dfSearchOpen === 'function') return Promise.resolve()
      if (searchModulePromise) return searchModulePromise
      const script = findSearchScript()
      if (!script?.dataset?.src) return Promise.resolve()
      const name = script.dataset.dragonflyModule
      loadedModules.add(name)
      searchModulePromise = import(script.dataset.src).catch(error => {
        loadedModules.delete(name)
        searchModulePromise = null
        console.error('[module]', error)
      })
      return searchModulePromise
    }
    const openLazySearch = async trigger => {
      if (typeof window.__dfSearchOpen === 'function') return
      await ensureSearchModule()
      window.__dfSearchOpen?.(trigger)
    }
    dragonfly.addAppEventListener(document, 'pointerenter', event => {
      if (event.target?.closest?.('#search-button')) ensureSearchModule()
    }, true)
    dragonfly.addAppEventListener(document, 'focusin', event => {
      if (event.target?.closest?.('#search-button')) ensureSearchModule()
    })
    dragonfly.addAppEventListener(document, 'click', event => {
      const btn = event.target?.closest?.('#search-button .search')
      if (!btn || typeof window.__dfSearchOpen === 'function') return
      event.preventDefault()
      openLazySearch(btn)
    })
    dragonfly.addAppEventListener(document, 'keydown', event => {
      if (event.defaultPrevented || event.isComposing || typeof window.__dfSearchOpen === 'function') return
      if (!findSearchScript()) return
      const key = typeof event.key === 'string' ? event.key.toLowerCase() : ''
      const isShortcut = ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === 'k')
      const active = document.activeElement
      const isEditable = Boolean(active && typeof active.matches === 'function' && (active.matches('input, textarea, select') || active.isContentEditable))
      const isSlash = !isShortcut && event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !isEditable && !document.querySelector('dialog[open]')
      if (!isShortcut && !isSlash) return
      event.preventDefault()
      openLazySearch(active)
    })
  }

  const scrollDownInIndex = () => {
    const handleScrollToDest = () => {
      dragonfly.scrollToDest(document.getElementById('content-inner').offsetTop, 300)
    }

    const $scrollDownEle = document.getElementById('scroll-down')
    $scrollDownEle && dragonfly.addPageEventListener($scrollDownEle, 'click', handleScrollToDest)
  }

  const shouldLoadSearchNow = name => Boolean(
    GLOBAL_CONFIG[name]?.preload || new URLSearchParams(location.search).has('highlight')
  )
  const optionalModuleMatches = {
    minisearch: () => shouldLoadSearchNow('minisearch'),
    fuse: () => shouldLoadSearchNow('fuse'),
    pagefind: () => shouldLoadSearchNow('pagefind'),
    encrypt_runtime: () => Boolean(document.querySelector('.df-encrypt-box')),
    echarts_runtime: () => Boolean(document.querySelector('#article-container .echarts-container')),
    mermaid_runtime: () => Boolean(document.querySelector('#article-container .mermaid-wrap, #article-container pre > code.mermaid, #article-container pre > code.language-mermaid')),
    chartjs_runtime: () => Boolean(document.querySelector('#article-container .chartjs-container')),
    subtitle_runtime: () => Boolean(document.getElementById('subtitle')),
    shuoshuo_runtime: () => GLOBAL_CONFIG_SITE.pageType === 'shuoshuo',
    newest_comments: () => Boolean(document.querySelector('#card-newest-comments .aside-list'))
  }

  const loadedModules = new Set()
  const loadOptionalModules = () => {
    document.querySelectorAll('script[data-dragonfly-module]').forEach(script => {
      const name = script.dataset.dragonflyModule
      const check = optionalModuleMatches[name]
      if (loadedModules.has(name) || (check && !check())) return
      loadedModules.add(name)
      import(script.dataset.src).catch(error => {
        loadedModules.delete(name)
        console.error('[module]', error)
      })
    })
  }

  const mountedArticles = new WeakSet()
  let copyMounted = false
  // 解密和页面挂载都可能进入这里：普通文章只挂载一次，说说翻页替换内容后强制重新挂载。
  const forPostFn = (eventOrForce = false) => {
    const force = eventOrForce === true
    const article = document.getElementById('article-container')
    if (!article || article.querySelector('.df-encrypt-box[data-encrypt-scope="post"]')) return
    if (!copyMounted && (GLOBAL_CONFIG.copy.tex || GLOBAL_CONFIG.copyright)) {
      copyMounted = true
      import('./modules/copy.js').then(({ addCopyHandler }) => addCopyHandler()).catch(() => { copyMounted = false })
    }
    const signal = dragonfly.pageSignal
    let ready
    if (force || !mountedArticles.has(article)) {
      mountedArticles.add(article)
      ready = import('./modules/article.js').then(({ mountArticle }) => {
        if (!signal.aborted && article.isConnected) mountArticle(article)
      }).catch(error => { mountedArticles.delete(article); console.error('[article]', error) })
    }
    if (article.querySelector('img') && (GLOBAL_CONFIG.isPhotoFigcaption || GLOBAL_CONFIG.lightbox !== 'null')) {
      import('./modules/media.js').then(({ mountMedia }) => { if (!signal.aborted && article.isConnected) mountMedia(article) })
    }
    const galleries = article.querySelectorAll('.gallery-container')
    if (galleries.length) import('./modules/gallery.js').then(({ addJustifiedGallery }) => { if (!signal.aborted && article.isConnected) addJustifiedGallery(galleries) })
    return ready
  }

  const refreshFn = (isSwup = false) => {
    initAdjust()
    goUpElement = document.getElementById('go-up')
    scrollPercentElement = goUpElement?.querySelector('.scroll-percent')

    if (GLOBAL_CONFIG_SITE.pageType === 'post') {
      addPostOutdateNotice()
      GLOBAL_CONFIG.relativeDate.post && relativeDate(document.querySelectorAll('#post-meta time'))
    } else {
      GLOBAL_CONFIG.relativeDate.homepage && relativeDate(document.querySelectorAll('#recent-posts time'))
      GLOBAL_CONFIG.runtime && addRuntime()
      addLastPushDate()
      toggleCardCategory()
    }

    // 在 relativeDate 隐藏原始 <time> 后再初始化瀑布流，确保高度测量准确。
    if (document.querySelector('#recent-posts.masonry')) import('./modules/gallery.js').then(({ justifiedIndexPostUI }) => justifiedIndexPostUI())

    GLOBAL_CONFIG_SITE.pageType === 'home' && scrollDownInIndex()
    scrollFn(isSwup)

    let articleReady
    if (GLOBAL_CONFIG_SITE.pageType !== 'shuoshuo') {
      articleReady = forPostFn()
      dragonfly.switchComments(document)
    }

    openMobileMenu()
    return articleReady
  }

  dragonfly.addGlobalFn('pageLoad', () => refreshFn(true), 'refreshFn')
  // Swup 开始拉取目标页 HTML 时并行预热 article.js，消除切页完成后的二次串行 RTT。
  let articlePrefetched = false
  dragonfly.addGlobalFn('navigationStart', () => {
    if (articlePrefetched) return
    articlePrefetched = true
    import('./modules/article.js').catch(() => { articlePrefetched = false })
  }, 'prefetchArticle')
  dragonfly.addAppEventListener(document, 'theme:page-load', loadOptionalModules)
  refreshFn(false)
  unRefreshFn()
  loadOptionalModules()

  // 处理内置加密引擎解锁事件
  dragonfly.addAppEventListener(window, 'dragonfly:decrypted', () => {
    forPostFn(true)
    loadOptionalModules()
    const encryptFn = window.globalFn && window.globalFn.encrypt ? window.globalFn.encrypt : {}
    Object.values(encryptFn).forEach(fn => {
      if (typeof fn === 'function') fn()
    })
  })

  dragonfly.addAppEventListener(document, 'shuoshuo:rendered', () => {
    forPostFn(true)
    loadOptionalModules()
  })
})
