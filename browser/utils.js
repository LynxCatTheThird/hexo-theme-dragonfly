// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
(() => {
  const dragonflyMethods = {
    debounce: (func, wait = 0, immediate = false) => {
      let timeout
      const debounced = (...args) => {
        const later = () => {
          timeout = null
          if (!immediate) func(...args)
        }
        const callNow = immediate && !timeout
        clearTimeout(timeout)
        timeout = setTimeout(later, wait)
        if (callNow) func(...args)
      }
      debounced.cancel = () => { clearTimeout(timeout); timeout = null }
      return debounced
    },

    rafThrottle: fn => {
      let rafId = null
      const throttled = (...args) => {
        if (rafId) return
        rafId = requestAnimationFrame(() => {
          fn(...args)
          rafId = null
        })
      }
      throttled.cancel = () => { cancelAnimationFrame(rafId); rafId = null }
      return throttled
    },

    overflowPaddingR: {
      add: () => {
        const paddingRight = window.innerWidth - document.body.clientWidth

        if (paddingRight > 0) {
          document.body.style.paddingRight = `${paddingRight}px`
          document.body.style.overflow = 'hidden'
          const header = document.getElementById('page-header')
          const menu = document.getElementById('menus')
          if (header && menu && header.classList.contains('nav-fixed')) {
            menu.style.paddingRight = `${paddingRight}px`
          }
        }
      },
      remove: () => {
        document.body.style.paddingRight = ''
        document.body.style.overflow = ''
        const menu = document.getElementById('menus')
        if (menu) menu.style.paddingRight = ''
      }
    },

    diffDate: (inputDate, more = false) => {
      const dateNow = new Date()
      const datePost = new Date(inputDate)
      const diffMs = dateNow - datePost
      const diffSec = diffMs / 1000
      const diffMin = diffSec / 60
      const diffHour = diffMin / 60
      const diffDay = diffHour / 24
      const diffMonth = diffDay / 30
      const { dateSuffix } = GLOBAL_CONFIG

      if (!more) return Math.floor(diffDay)

      if (diffMonth > 12) return datePost.toISOString().slice(0, 10)
      if (diffMonth >= 1) return `${Math.floor(diffMonth)} ${dateSuffix.month}`
      if (diffDay >= 1) return `${Math.floor(diffDay)} ${dateSuffix.day}`
      if (diffHour >= 1) return `${Math.floor(diffHour)} ${dateSuffix.hour}`
      if (diffMin >= 1) return `${Math.floor(diffMin)} ${dateSuffix.min}`
      return dateSuffix.just
    },

    loadComment: (dom, callback, options = {}) => {
      const signal = dragonfly.pageSignal
      if (!dom || signal.aborted) return
      if ('IntersectionObserver' in window) {
        const observerItem = new IntersectionObserver(entries => {
          if (!signal.aborted && dom.isConnected && entries.some(entry => entry.isIntersecting)) {
            callback()
            observerItem.disconnect()
          }
        }, { rootMargin: '300px 0px', threshold: [0], ...options })
        observerItem.observe(dom)
        signal.addEventListener('abort', () => observerItem.disconnect(), { once: true })
      } else {
        callback()
      }
    },

    scrollToDest: pos => {
      const currentPos = window.scrollY
      const isNavFixed = document.getElementById('page-header')?.classList.contains('fixed')
      if (currentPos > pos || isNavFixed) pos = pos - 70

      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      window.scrollTo({ top: pos, behavior })
    },

    animateIn: (ele, animation) => {
      ele.style.display = 'block'
      ele.style.animation = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? '' : animation
    },

    animateOut: (ele, animation) => {
      const handleAnimationEnd = () => {
        ele.style.display = ''
        ele.style.animation = ''
        ele.removeEventListener('animationend', handleAnimationEnd)
      }
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return handleAnimationEnd()
      ele.addEventListener('animationend', handleAnimationEnd)
      ele.style.animation = animation
    },

    wrap: (selector, eleType, options) => {
      const createEle = document.createElement(eleType)
      for (const [key, value] of Object.entries(options)) {
        createEle.setAttribute(key, value)
      }
      selector.parentNode.insertBefore(createEle, selector)
      createEle.appendChild(selector)
    },

    isHidden: ele => ele.offsetHeight === 0 && ele.offsetWidth === 0,

    getEleTop: ele => ele.getBoundingClientRect().top + window.scrollY,

    loadLightbox: async ele => {
      const signal = dragonfly.pageSignal
      const service = GLOBAL_CONFIG.lightbox
      ele = [...ele].filter(element => element.isConnected)
      if (!ele.length || !['medium_zoom', 'photoswipe'].includes(service)) return

      if (service === 'medium_zoom') {
        try {
          await dragonfly.getScript(GLOBAL_CONFIG.lightboxSrc)
        } catch (error) { console.error('[lightbox]', error); return }
        if (signal.aborted) return
        ele = ele.filter(element => element.isConnected)
        if (!ele.length || typeof window.mediumZoom !== 'function') return
        const zoom = window.mediumZoomInstance || (window.mediumZoomInstance = mediumZoom({ background: 'var(--zoom-bg)', ...GLOBAL_CONFIG.lightboxOptions }))
        zoom.attach(ele)

        dragonfly.addGlobalFn('pageCleanup', () => {
          window.mediumZoomInstance && window.mediumZoomInstance.detach()
        }, 'mediumZoom')
        return
      }

      if (service === 'photoswipe') {
        const safeLightboxHref = raw => {
          const trimmed = String(raw ?? '').trim()
          if (!trimmed) return ''
          if (/^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|ico|x-icon);/i.test(trimmed)) return trimmed
          try {
            const resolved = new URL(trimmed, location.origin)
            return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : ''
          } catch {
            return ''
          }
        }
        const syncAnchorSize = (anchor, img) => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            anchor.dataset.pswpWidth = String(img.naturalWidth)
            anchor.dataset.pswpHeight = String(img.naturalHeight)
            return
          }
          const attrW = parseInt(img.getAttribute('width'), 10)
          const attrH = parseInt(img.getAttribute('height'), 10)
          if (attrW > 0 && attrH > 0) {
            anchor.dataset.pswpWidth = String(attrW)
            anchor.dataset.pswpHeight = String(attrH)
          }
          dragonfly.addPageEventListener(img, 'load', () => {
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              anchor.dataset.pswpWidth = String(img.naturalWidth)
              anchor.dataset.pswpHeight = String(img.naturalHeight)
            }
          }, { once: true })
        }

        ele.forEach(i => {
          const target = i.parentNode?.tagName === 'PICTURE' ? i.parentNode : i
          let anchor = target.parentNode?.tagName === 'A' ? target.parentNode : null
          if (!anchor) {
            const dataSrc = safeLightboxHref(i.dataset.lazySrc || i.src)
            if (!dataSrc) return
            const dataCaption = i.title || i.alt || ''
            dragonfly.wrap(target, 'a', {
              href: dataSrc,
              'data-pswp-lightbox': 'gallery',
              'data-pswp-caption': dataCaption
            })
            anchor = target.parentNode
          }
          if (anchor?.hasAttribute('data-pswp-lightbox')) {
            syncAnchorSize(anchor, i)
          }
        })

        // 仅在首次悬停或点击图片时按需加载 PhotoSwipe 运行时与样式，未交互文章不额外拉取灯箱资源。
        if (window.__dfPswpBoundSignal === signal) return
        window.__dfPswpBoundSignal = signal
        let pswpInitPromise = null

        const ensurePhotoSwipe = () => {
          if (window.photoswipeLightbox) return Promise.resolve(window.photoswipeLightbox)
          if (pswpInitPromise) return pswpInitPromise
          pswpInitPromise = (async () => {
            const loaders = [dragonfly.getScript(GLOBAL_CONFIG.lightboxSrc)]
            if (GLOBAL_CONFIG.lightboxCssSrc) loaders.push(dragonfly.getCSS(GLOBAL_CONFIG.lightboxCssSrc))
            await Promise.all(loaders)
            if (signal.aborted || typeof window.PhotoSwipeLightbox !== 'function') return null
            if (window.photoswipeLightbox) return window.photoswipeLightbox
            const lightbox = new window.PhotoSwipeLightbox({
              gallery: document.body,
              children: 'a[data-pswp-lightbox]',
              bgOpacity: 0.85,
              wheelToZoom: true,
              padding: { top: 24, bottom: 48, left: 20, right: 20 },
              pswpModule: async () => {
                await dragonfly.getScript(GLOBAL_CONFIG.lightboxCoreSrc)
                return window.PhotoSwipe
              },
              ...GLOBAL_CONFIG.lightboxOptions
            })
            lightbox.addFilter('domItemData', (itemData, element) => {
              const img = element.querySelector('img')
              if (img && (!itemData.width || !itemData.height)) {
                itemData.w = itemData.width = img.naturalWidth || parseInt(img.getAttribute('width'), 10) || img.clientWidth || 1200
                itemData.h = itemData.height = img.naturalHeight || parseInt(img.getAttribute('height'), 10) || img.clientHeight || 800
              }
              return itemData
            })
            lightbox.on('uiRegister', () => {
              lightbox.pswp.ui.registerElement({
                name: 'custom-caption',
                order: 9,
                isButton: false,
                appendTo: 'root',
                html: '',
                onInit: (el, pswp) => {
                  pswp.on('change', () => {
                    const curr = pswp.currSlide?.data?.element
                    const caption = curr?.dataset?.pswpCaption || ''
                    el.textContent = caption
                    el.hidden = !caption
                  })
                }
              })
            })
            lightbox.on('afterInit', () => {
              const pswp = lightbox.pswp
              pswp.on('loadComplete', ({ content, slide }) => {
                const el = content.data?.element
                const loaded = content.element
                if (!el || !loaded?.naturalWidth || !loaded?.naturalHeight) return
                if (Number(el.dataset.pswpWidth) === loaded.naturalWidth && Number(el.dataset.pswpHeight) === loaded.naturalHeight) return
                el.dataset.pswpWidth = String(loaded.naturalWidth)
                el.dataset.pswpHeight = String(loaded.naturalHeight)
                content.data.width = content.width = loaded.naturalWidth
                content.data.height = content.height = loaded.naturalHeight
                slide?.updateContentSize(true)
              })
            })
            lightbox.init()
            window.photoswipeLightbox = lightbox

            dragonfly.addGlobalFn('pageCleanup', () => {
              pswpInitPromise = null
              if (window.photoswipeLightbox) {
                const pswp = window.photoswipeLightbox.pswp || window.pswp
                if (pswp && !pswp.opener?.isOpen) {
                  pswp.animations?.stopAll()
                  pswp.isDestroying = true
                  pswp.destroy()
                }
                window.photoswipeLightbox.destroy()
                window.photoswipeLightbox = null
              }
            }, 'photoswipe')
            return lightbox
          })().catch(error => {
            pswpInitPromise = null
            if (!signal.aborted) console.error('[lightbox]', error)
            return null
          })
          return pswpInitPromise
        }

        dragonfly.addPageEventListener(document, 'pointerenter', e => {
          if (window.photoswipeLightbox || pswpInitPromise) return
          if (e.target?.closest?.('a[data-pswp-lightbox]')) ensurePhotoSwipe()
        }, { capture: true, passive: true })

        dragonfly.addPageEventListener(document, 'click', async e => {
          if (window.photoswipeLightbox) return
          const anchor = e.target?.closest?.('a[data-pswp-lightbox]')
          if (!anchor) return
          e.preventDefault()
          const lightbox = await ensurePhotoSwipe()
          if (!lightbox || signal.aborted || !anchor.isConnected) return
          const anchors = [...document.querySelectorAll('a[data-pswp-lightbox]')]
          const idx = anchors.indexOf(anchor)
          if (idx >= 0) lightbox.loadAndOpen(idx)
        })
      }
    },

    setLoading: {
      add: ele => {
        if (!ele || ele.nextElementSibling?.classList.contains('loading-container')) return
        const html = `
        <div class="loading-container" aria-hidden="true">
          <div class="loading-skeleton">
            <span class="df-skeleton"></span>
            <span class="df-skeleton"></span>
            <span class="df-skeleton"></span>
          </div>
        </div>
      `
        ele.insertAdjacentHTML('afterend', html)
      },
      remove: ele => {
        const next = ele?.nextElementSibling
        if (next?.classList.contains('loading-container')) next.remove()
      }
    },

    updateAnchor: anchor => {
      if (anchor !== window.location.hash) {
        if (!anchor) anchor = location.pathname + location.search
        const title = GLOBAL_CONFIG_SITE.title
        window.history.replaceState({
          ...window.history.state,
          url: new URL(anchor, location.href).href,
          title
        }, title, anchor)
      }
    },

    getScrollPercent: (() => {
      let cache = new WeakMap()

      window.addEventListener('resize', () => {
        cache = new WeakMap()
      }, { signal: window.dragonfly?.appSignal })

      return (currentTop, ele, useDocHeight = ele === document.body) => {
        const eleHeight = ele.clientHeight
        const winHeight = window.innerHeight
        const cacheData = cache.get(ele)
        let data = cacheData

        if (
          !cacheData ||
          cacheData.docHeight !== eleHeight ||
          cacheData.winHeight !== winHeight ||
          cacheData.useDocHeight !== useDocHeight
        ) {
          const headerHeight = ele.offsetTop
          const contentMath = useDocHeight
            ? Math.max(eleHeight - winHeight, document.documentElement.scrollHeight - winHeight)
            : Math.max(eleHeight - winHeight, 1)

          data = {
            docHeight: eleHeight,
            winHeight,
            useDocHeight,
            headerHeight,
            contentMath
          }

          cache.set(ele, data)
        }

        const scrollPercent = (currentTop - data.headerHeight) / data.contentMath
        return Math.max(0, Math.min(100, Math.round(scrollPercent * 100)))
      }
    })(),

    addPageEventListener: (ele, event, fn, option = false) => {
      // 调用方取消与离页取消均能解绑；节流回调还需清理自身排队的任务。
      const options = typeof option === 'boolean' ? { capture: option } : option
      const signal = options.signal && AbortSignal.any ? AbortSignal.any([options.signal, dragonfly.pageSignal]) : dragonfly.pageSignal
      if (options.signal?.aborted) return
      ele.addEventListener(event, fn, { ...options, signal })
      if (fn.cancel) signal.addEventListener('abort', fn.cancel, { once: true })
      if (options.signal && !AbortSignal.any) options.signal.addEventListener('abort', () => ele.removeEventListener(event, fn, options), { once: true, signal: dragonfly.pageSignal })
    },

    addAppEventListener: (ele, event, fn, option = false) => {
      const options = typeof option === 'boolean' ? { capture: option } : option
      ele.addEventListener(event, fn, { ...options, signal: dragonfly.appSignal })
    },

    switchComments: (el = document, path) => {
      const switchBtn = el.querySelector('#switch-btn')
      if (!switchBtn) return

      let switchDone = false
      const postComment = el.querySelector('#post-comment')
      const handleSwitchBtn = () => {
        postComment.classList.toggle('move')
        switchBtn.setAttribute('aria-checked', postComment.classList.contains('move'))
        if (!switchDone && typeof loadOtherComment === 'function') {
          switchDone = true
          loadOtherComment(el, path)
        }
      }
      dragonfly.addPageEventListener(switchBtn, 'click', handleSwitchBtn)
    }
  }

  Object.assign(window.dragonfly || (window.dragonfly = {}), dragonflyMethods)
})()
