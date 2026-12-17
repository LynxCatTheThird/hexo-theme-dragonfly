// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
'use strict'

hexo.extend.helper.register('inject_head_js', function () {
  const { darkmode, aside, navigation } = this.theme
  const start = darkmode.start ?? 6
  const end = darkmode.end ?? 18
  const { theme_color: themeColor } = hexo.theme.config
  const themeColorLight = (themeColor && themeColor.enable && themeColor.meta_theme_color_light) || '#ffffff'
  const themeColorDark = (themeColor && themeColor.enable && themeColor.meta_theme_color_dark) || '#0d0d0d'

  // 会话引导只生成一次：资源请求按 URL 复用，页面 signal 由导航层替换。
  const createCustomJs = () => `
    const saveToLocal = {
      set: (key, value, ttl) => {
        try {
          const data = { value }

          if (ttl != null) {
            data.expiry = Date.now() + ttl * 86400000
          }

          localStorage.setItem(key, JSON.stringify(data))
        } catch (e) {
          console.error(e)
        }
      },
      get: key => {
        try {
          const itemStr = localStorage.getItem(key)
          if (!itemStr) return

          const data = JSON.parse(itemStr)

          if (data.expiry && Date.now() > data.expiry) {
            localStorage.removeItem(key)
            return
          }

          return data.value
        } catch {
          try {
            localStorage.removeItem(key)
          } catch {}
        }
      }
    }

    const assetLoader = (tag, defaults, source) => {
      const cache = new Map()
      return (url, attributes = {}) => {
        if (cache.has(url)) return cache.get(url)
        const promise = new Promise((resolve, reject) => {
          const element = Object.assign(document.createElement(tag), defaults, { [source]: url })
          for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
          element.onload = resolve
          element.onerror = () => {
            cache.delete(url)
            element.remove()
            reject(new Error('Failed to load ' + tag + ': ' + url))
          }
          document.head.appendChild(element)
        })
        cache.set(url, promise)
        return promise
      }
    }
    const loadCSS = assetLoader('link', { rel: 'stylesheet' }, 'href')
    const appController = new AbortController()
    let pageController = new AbortController()
    let callbackId = 0
    window.dragonfly = {
      get appSignal () { return appController.signal },
      get pageSignal () { return pageController.signal },
      resetPageScope: () => { pageController.abort(); pageController = new AbortController() },
      saveToLocal,
      getScript: assetLoader('script', { async: true }, 'src'),
      getCSS: (url, id) => loadCSS(url, id ? { id } : {}),
      // 页面回调随所属页面一同释放。
      addPageFn: (key, fn, name) => {
        const id = dragonfly.addGlobalFn(key, fn, name)
        if (id === undefined) return
        dragonfly.pageSignal.addEventListener('abort', () => {
          if (window.globalFn?.[key]?.[id] === fn) delete window.globalFn[key][id]
        }, { once: true })
      },
      addGlobalFn: (key, fn, name = false, parent = window) => {
        if (!${navigation.enable} && ['pageLoad', 'pageCleanup', 'navigationStart'].includes(key)) return
        const globalFn = parent.globalFn || {}
        globalFn[key] = globalFn[key] || {}
        const id = name || ('callback:' + ++callbackId)
        globalFn[key][id] = fn
        parent.globalFn = globalFn
        return id
      }
    }
  `

  const createDarkmodeJs = () => {
    if (!darkmode.enable) return ''

    const transitionMode = ['fade', 'ripple', 'none'].includes(darkmode.transition) ? darkmode.transition : 'fade'
    const timeFallback = `
      const hour = new Date().getHours()
      const isNight = ${start} < ${end}
        ? hour < ${start} || hour >= ${end}
        : hour >= ${start} || hour < ${end}
      isNight ? activateDarkMode() : activateLightMode()
    `
    const autoMode = darkmode.auto_change
    const automatic = autoMode === 1 ? `
      const dark = window.matchMedia('(prefers-color-scheme: dark)')
      const light = window.matchMedia('(prefers-color-scheme: light)')
      if (light.matches) activateLightMode()
      else if (dark.matches) activateDarkMode()
      else { ${timeFallback} }
      dark.addEventListener('change', e => {
        if (saveToLocal.get('theme') === undefined) {
          const nextMode = e.matches ? 'dark' : 'light'
          Promise.resolve(switchTheme(nextMode, null, '${transitionMode}' === 'ripple' ? 'fade' : '${transitionMode}')).then(() => {
            requestAnimationFrame(() => {
              Object.values(window.globalFn?.themeChange || {}).forEach(fn => {
                if (typeof fn === 'function') fn(nextMode)
              })
            })
          })
        }
      }, { signal: dragonfly.appSignal })
    ` : autoMode === 2 ? timeFallback : ''

    return `
      let themeSwitchFrame = 0
      const setTheme = theme => {
        const root = document.documentElement
        const changing = Boolean(document.body) && root.dataset.theme && root.dataset.theme !== theme
        if (changing) {
          root.classList.add('df-theme-switching')
          if (themeSwitchFrame) cancelAnimationFrame(themeSwitchFrame)
        }
        root.dataset.theme = theme
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '${themeColorDark}' : '${themeColorLight}')
        if (changing) {
          void root.offsetHeight
          themeSwitchFrame = requestAnimationFrame(() => {
            themeSwitchFrame = 0
            root.classList.remove('df-theme-switching')
          })
        }
      }
      const activateDarkMode = dragonfly.activateDarkMode = () => setTheme('dark')
      const activateLightMode = dragonfly.activateLightMode = () => setTheme('light')
      const switchTheme = dragonfly.switchTheme = (next, event, overrideMode) => {
        const mode = overrideMode || '${transitionMode}'
        const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (mode === 'none' || reduce || typeof document.startViewTransition !== 'function') {
          setTheme(next)
          return Promise.resolve()
        }
        const root = document.documentElement
        root.dataset.vtMode = mode
        let x = window.innerWidth / 2
        let y = window.innerHeight / 2
        if (event && typeof event.clientX === 'number' && (event.clientX || event.clientY)) {
          x = event.clientX
          y = event.clientY
        } else {
          const btn = document.getElementById('darkmode')
          if (btn) {
            const rect = btn.getBoundingClientRect()
            if (rect.width || rect.height) {
              x = rect.left + rect.width / 2
              y = rect.top + rect.height / 2
            }
          }
        }
        const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
        const transition = document.startViewTransition(() => { setTheme(next) })
        if (mode === 'ripple') {
          transition.ready.then(() => {
            root.animate(
              { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + endRadius + 'px at ' + x + 'px ' + y + 'px)'] },
              { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
            )
          }).catch(() => {})
        }
        transition.finished.finally(() => {
          delete root.dataset.vtMode
        }).catch(() => {})
        return Promise.resolve(transition.updateCallbackDone).catch(() => {})
      }
      dragonfly.syncThemeColor = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
      const theme = saveToLocal.get('theme')
      if (theme === undefined) { ${automatic} }
      else {
        ${autoMode === 1 || autoMode === 2
          ? "theme === 'light' ? activateLightMode() : activateDarkMode()"
          : "if (theme === 'dark') activateDarkMode(); else if (theme === 'light') activateLightMode()"}
      }
    `
  }

  const createAsideStatusJs = () => {
    if (!aside.enable || !aside.button) return ''
    return `
      const asideStatus = saveToLocal.get('aside-status')
      if (asideStatus !== undefined) {
        document.documentElement.classList.toggle('hide-aside', asideStatus === 'hide')
      }
    `
  }

  const createDetectAppleJs = () => `
    if (/iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent)) {
      document.documentElement.classList.add('apple')
    }
  `

  return `<script data-swup-theme>
    (() => {
      ${createCustomJs()}
      ${createDarkmodeJs()}
      ${createAsideStatusJs()}
      ${createDetectAppleJs()}
    })()
  </script>`
})
