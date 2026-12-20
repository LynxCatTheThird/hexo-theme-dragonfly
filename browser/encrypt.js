// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
import { renderIcon, updateIcon } from './shared/icons.js'
import { ICON_UNLOCK, ICON_LOCK, ICON_EYE, ICON_EYE_SLASH } from './shared/ui-icons.js'

const AAD_PREFIX = 'dragonfly-encrypt-v1:'
const STORAGE_PREFIX = 'df-enc:'

const fromBase64 = b64 => {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const toBase64 = bytes => {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let bin = ''
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i])
  return btoa(bin)
}

const getStorage = ttl => {
  try {
    if (ttl === 'session') return window.sessionStorage
    if (typeof ttl === 'number' && ttl > 0) return window.localStorage
  } catch {}
  return null
}

const getStorageKey = id => `${STORAGE_PREFIX}${window.location.pathname}:${id || 'post'}`

const clearCachedKey = id => {
  const key = getStorageKey(id)
  try { window.sessionStorage?.removeItem(key) } catch {}
  try { window.localStorage?.removeItem(key) } catch {}
}

const readCachedKey = (id, salt, ttl) => {
  if (!ttl) {
    clearCachedKey(id)
    return null
  }
  const storage = getStorage(ttl)
  if (!storage) return null
  const key = getStorageKey(id)
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.key !== 'string' || parsed.salt !== salt) {
      storage.removeItem(key)
      return null
    }
    if (typeof parsed.expires_at === 'number' && Date.now() >= parsed.expires_at) {
      storage.removeItem(key)
      return null
    }
    return parsed.key
  } catch {
    try { storage.removeItem(key) } catch {}
    return null
  }
}

const writeCachedKey = (id, salt, ttl, rawKeyBase64) => {
  const storage = getStorage(ttl)
  if (!storage) return
  const record = { key: rawKeyBase64, salt }
  if (typeof ttl === 'number' && ttl > 0) {
    record.expires_at = Date.now() + ttl * 60 * 1000
  }
  try {
    storage.setItem(getStorageKey(id), JSON.stringify(record))
  } catch {}
}

const deriveAesKey = async (password, saltBytes, iterations, extractable) => {
  const enc = new TextEncoder()
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    extractable,
    ['decrypt']
  )
}

const importRawAesKey = async rawKeyBase64 => window.crypto.subtle.importKey(
  'raw',
  fromBase64(rawKeyBase64),
  { name: 'AES-GCM', length: 256 },
  false,
  ['decrypt']
)

const decryptWithKey = async (aesKey, payload) => {
  const iv = fromBase64(payload.iv)
  const ct = fromBase64(payload.ct)
  const aad = new TextEncoder().encode(`${AAD_PREFIX}${payload.scope || 'post'}`)
  const plainBuf = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: aad },
    aesKey,
    ct
  )
  return JSON.parse(new TextDecoder().decode(plainBuf))
}

const mountBox = (box, signal, autoFocus) => {
  if (!box || box.__dfEncryptMounted) return
  box.__dfEncryptMounted = true

  const payloadScript = box.querySelector('script.df-encrypt-payload')
  if (!payloadScript) return
  let payload
  try {
    payload = JSON.parse(payloadScript.textContent || '{}')
  } catch {
    return
  }

  const labels = payload.labels || {}
  const scope = payload.scope || box.dataset.encryptScope || 'post'
  const blockId = payload.id || box.dataset.encryptId || 'post'
  const ttl = payload.ttl || 0
  const showLockBar = Boolean(payload.lock_button)
  const lockedSnapshot = box.cloneNode(true)

  const form = box.querySelector('.df-encrypt-form')
  const input = box.querySelector('.df-encrypt-input')
  const submitBtn = box.querySelector('.df-encrypt-submit')
  const toggleBtn = box.querySelector('.df-encrypt-toggle')
  const errorEl = box.querySelector('.df-encrypt-error')

  const showError = msg => {
    if (!errorEl) return
    errorEl.textContent = msg || ''
    box.classList.remove('is-error')
    if (msg) {
      // 触发错误抖动动画重放。
      void box.offsetWidth
      box.classList.add('is-error')
    }
  }

  const setBusy = busy => {
    if (form) form.setAttribute('aria-busy', busy ? 'true' : 'false')
    if (input) input.disabled = busy
    if (submitBtn) {
      submitBtn.disabled = busy
      submitBtn.textContent = busy ? (labels.unlocking || 'Decrypting...') : (labels.submit || 'Unlock')
    }
  }

  const renderUnlocked = (decrypted, fromCache) => {
    if (signal.aborted || !box.isConnected) return
    const wrapper = document.createElement('div')
    wrapper.className = scope === 'block'
      ? 'df-encrypt-unlocked df-encrypt-unlocked-block'
      : 'df-encrypt-unlocked df-encrypt-unlocked-post'
    wrapper.dataset.encryptScope = scope
    wrapper.dataset.encryptId = blockId

    if (showLockBar || fromCache) {
      const bar = document.createElement('aside')
      bar.className = 'post-notice encrypt-notice post-notice-style-flat'
      bar.setAttribute('role', 'note')
      const badge = document.createElement('span')
      badge.className = 'post-notice-badge'
      badge.setAttribute('aria-hidden', 'true')
      badge.innerHTML = renderIcon(ICON_UNLOCK, 'fas fa-unlock')
      const barBody = document.createElement('div')
      barBody.className = 'post-notice-body'
      const title = document.createElement('strong')
      title.className = 'post-notice-title'
      title.textContent = labels.locked_notice || 'Content unlocked'
      const lockBtn = document.createElement('button')
      lockBtn.type = 'button'
      lockBtn.className = 'post-notice-link df-encrypt-relock'
      lockBtn.innerHTML = `${renderIcon(ICON_LOCK, 'fas fa-lock', 'aria-hidden="true"')}<span></span>`
      lockBtn.querySelector('span').textContent = labels.lock || 'Lock again'
      dragonfly.addPageEventListener(lockBtn, 'click', () => {
        clearCachedKey(blockId)
        if (!wrapper.isConnected) return
        if (scope === 'post') {
          const tocCard = document.getElementById('card-toc')
          const tocContent = tocCard?.querySelector('.toc-content')
          if (tocContent) {
            tocContent.innerHTML = ''
            tocContent.style.display = 'none'
          }
          if (tocCard) tocCard.style.display = 'none'
          if (typeof GLOBAL_CONFIG_SITE !== 'undefined') GLOBAL_CONFIG_SITE.isToc = false
        }
        const freshBox = lockedSnapshot.cloneNode(true)
        wrapper.replaceWith(freshBox)
        mountBox(freshBox, signal, scope === 'post')
      })
      barBody.append(title, lockBtn)
      bar.append(badge, barBody)
      wrapper.appendChild(bar)
    }

    const body = document.createElement('div')
    body.className = 'df-encrypt-content'
    body.innerHTML = decrypted.html || ''
    wrapper.appendChild(body)

    box.replaceWith(wrapper)

    if (scope === 'post' && decrypted.toc) {
      const tocCard = document.getElementById('card-toc')
      const tocContent = tocCard?.querySelector('.toc-content')
      if (tocContent) {
        if (tocCard) tocCard.style.display = ''
        tocContent.innerHTML = decrypted.toc
        tocContent.style.display = 'block'
        if (typeof GLOBAL_CONFIG_SITE !== 'undefined') GLOBAL_CONFIG_SITE.isToc = true
      }
    }

    window.dispatchEvent(new CustomEvent('dragonfly:decrypted', {
      detail: { scope, id: blockId, container: wrapper }
    }))
  }

  if (toggleBtn && input) {
    dragonfly.addPageEventListener(toggleBtn, 'click', () => {
      const showing = input.type === 'text'
      input.type = showing ? 'password' : 'text'
      toggleBtn.setAttribute('aria-pressed', showing ? 'false' : 'true')
      toggleBtn.setAttribute('aria-label', showing ? (labels.show_password || 'Show password') : (labels.hide_password || 'Hide password'))
      const icon = toggleBtn.querySelector('i')
      if (icon) updateIcon(icon, showing ? ICON_EYE : ICON_EYE_SLASH, showing ? 'fas fa-eye' : 'fas fa-eye-slash')
    })
  }

  if (form) {
    dragonfly.addPageEventListener(form, 'submit', async event => {
      event.preventDefault()
      if (signal.aborted || !box.isConnected) return
      if (!window.crypto?.subtle) {
        showError(labels.no_crypto || 'HTTPS or localhost is required.')
        return
      }
      const password = input ? input.value : ''
      if (!password) {
        showError(labels.empty_password || 'Please enter the password.')
        input?.focus()
        return
      }
      showError('')
      setBusy(true)
      try {
        const wantCache = Boolean(ttl)
        const aesKey = await deriveAesKey(password, fromBase64(payload.salt), payload.iter || 600000, wantCache)
        if (signal.aborted || !box.isConnected) return
        const decrypted = await decryptWithKey(aesKey, payload)
        if (signal.aborted || !box.isConnected) return
        if (wantCache) {
          const rawKey = await window.crypto.subtle.exportKey('raw', aesKey)
          if (!signal.aborted && box.isConnected) writeCachedKey(blockId, payload.salt, ttl, toBase64(rawKey))
        }
        if (input) input.value = ''
        renderUnlocked(decrypted, false)
      } catch {
        if (signal.aborted || !box.isConnected) return
        setBusy(false)
        showError(labels.wrong_pass_message || 'Incorrect password.')
        if (input) {
          input.focus()
          input.select()
        }
      }
    })
  }

  // 尝试用未过期且盐值匹配的派生密钥自动解锁。
  const cachedKey = readCachedKey(blockId, payload.salt, ttl)
  if (cachedKey && window.crypto?.subtle) {
    setBusy(true)
    importRawAesKey(cachedKey)
      .then(key => decryptWithKey(key, payload))
      .then(decrypted => {
        if (!signal.aborted && box.isConnected) renderUnlocked(decrypted, true)
      })
      .catch(() => {
        clearCachedKey(blockId)
        if (!signal.aborted && box.isConnected) {
          setBusy(false)
          if (autoFocus && input && (!document.activeElement || document.activeElement === document.body)) {
            input.focus({ preventScroll: true })
          }
        }
      })
    return
  }

  if (box.__dfPendingSubmit) {
    box.__dfPendingSubmit = false
    if (form && typeof form.requestSubmit === 'function') form.requestSubmit()
    return
  }

  if (autoFocus && input && (!document.activeElement || document.activeElement === document.body)) {
    input.focus({ preventScroll: true })
  }
}

export const mountEncryptBoxes = (root = document) => {
  const signal = dragonfly.pageSignal
  const boxes = root.querySelectorAll('.df-encrypt-box')
  if (!boxes.length) return
  let focusedPost = false
  boxes.forEach(box => {
    const isPost = box.dataset.encryptScope === 'post'
    const shouldFocus = isPost && !focusedPost
    if (shouldFocus) focusedPost = true
    mountBox(box, signal, shouldFocus)
  })
}

const init = () => mountEncryptBoxes(document)
dragonfly.addGlobalFn('pageLoad', init, 'dragonflyEncrypt')
dragonfly.addGlobalFn('encrypt', init, 'dragonflyEncryptNested')
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true })
} else {
  init()
}
