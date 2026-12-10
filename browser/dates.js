// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目修改；来源、原作者署名与第三方许可见 NOTICE。
const addRuntime = () => {
  const $runtimeCount = document.getElementById('runtimeshow')
  if ($runtimeCount) {
    const publishDate = $runtimeCount.getAttribute('data-publishDate')
    $runtimeCount.textContent = `${dragonfly.diffDate(publishDate)} ${GLOBAL_CONFIG.runtime}`
  }
}

const addLastPushDate = () => {
  const $lastPushDateItem = document.getElementById('last-push-date')
  if ($lastPushDateItem) {
    const lastPushDate = $lastPushDateItem.getAttribute('data-lastPushDate')
    $lastPushDateItem.textContent = dragonfly.diffDate(lastPushDate, true)
  }
}

const addPostOutdateNotice = () => {
  const ele = document.getElementById('post-outdate-notice')
  if (!ele) return

  let data
  try {
    data = JSON.parse(ele.getAttribute('data') || '{}')
  } catch {
    return
  }
  const { limitDay, message, postUpdate } = data
  const diffDay = dragonfly.diffDate(postUpdate)
  const limit = Number(limitDay)
  if (Number.isFinite(diffDay) && Number.isFinite(limit) && diffDay >= limit) {
    const desc = ele.querySelector('.post-notice-desc') || ele
    desc.textContent = String(message || '').replace(/\$\{days}/g, diffDay)
    ele.hidden = false
  }
}

const relativeDate = selector => {
  selector.forEach(item => {
    item.textContent = dragonfly.diffDate(item.getAttribute('datetime'), true)
    item.style.display = 'inline'
  })
}

export { addRuntime, addLastPushDate, relativeDate, addPostOutdateNotice }
