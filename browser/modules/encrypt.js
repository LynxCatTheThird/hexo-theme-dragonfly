// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
export const mountEncryptedArticle = (article, { win = typeof window === 'undefined' ? undefined : window, dragonfly = win?.dragonfly } = {}) => {
  const container = article?.querySelector?.('.hbe-container')
  if (!container) return false

  if (typeof win?.hexoBlogEncrypt?.init === 'function') {
    win.hexoBlogEncrypt.init(article)
    return true
  }

  const next = container.nextElementSibling
  const script = next?.tagName === 'SCRIPT' && next.getAttribute('src')
    ? next
    : article.querySelector('script[data-pjax][src], script[src*="hbe"]')
  const form = container.querySelector('form')
  let pendingSubmit = false

  if (form && dragonfly?.addPageEventListener) {
    dragonfly.addPageEventListener(form, 'submit', event => {
      if (win?.hexoBlogEncrypt) return
      event.preventDefault()
      pendingSubmit = true
    })
  }

  const src = script?.getAttribute?.('src') || script?.src
  if (src && dragonfly?.getScript) {
    const signal = dragonfly.pageSignal
    dragonfly.getScript(src).then(() => {
      if (signal?.aborted || !container.isConnected) return
      win?.hexoBlogEncrypt?.init?.(article)
      if (pendingSubmit && form?.isConnected) {
        pendingSubmit = false
        if (typeof form.requestSubmit === 'function') form.requestSubmit()
        else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      }
    }).catch(error => {
      if (!signal?.aborted) console.error('[encrypt]', error)
    })
  }

  return true
}
