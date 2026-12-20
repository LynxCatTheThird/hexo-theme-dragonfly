// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
const isSvgMode = () => typeof GLOBAL_CONFIG === 'undefined' || GLOBAL_CONFIG.iconMode !== 'font'

const svgMarkup = icon => icon
  ? `<svg aria-hidden="true" viewBox="${icon[0]}"><path fill="currentColor" d="${icon[1]}"/></svg>`
  : ''

export const renderIcon = (icon, className, attrs = '') => {
  const attrPart = attrs ? ` ${attrs}` : ''
  if (!isSvgMode() || !icon) return `<i class="${className}"${attrPart}></i>`
  return `<i class="${className} df-svg-icon"${attrPart}>${svgMarkup(icon)}</i>`
}

export const updateIcon = (el, icon, className) => {
  if (!el) return
  const useSvg = isSvgMode() && Boolean(icon)
  el.className = useSvg ? `${className} df-svg-icon` : className
  el.innerHTML = useSvg ? svgMarkup(icon) : ''
}
