// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const { deepMerge } = require('hexo-util')
const defaultConfig = require('./default_config')
const { resolveFaUnicode, toMaskDataUri } = require('./icons')

const DEFAULT_STYLES_DIR = path.resolve(__dirname, '../../styles')
const CSS_TARGETS = ['chrome109', 'firefox115', 'safari16']

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// 解析常见十六进制与 rgb/rgba 颜色，无法静态解析时返回 null 并交由 CSS 原生语法处理。
function parseColor (input) {
  if (typeof input !== 'string') return null
  const raw = input.trim()
  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)
  if (hex) {
    const h = hex[1]
    if (h.length === 3 || h.length === 4) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1
      }
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
    }
  }
  const rgb = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i)
  if (rgb) {
    return {
      r: clamp(Number(rgb[1]), 0, 255),
      g: clamp(Number(rgb[2]), 0, 255),
      b: clamp(Number(rgb[3]), 0, 255),
      a: rgb[4] === undefined ? 1 : clamp(Number(rgb[4]), 0, 1)
    }
  }
  return null
}

function rgbToHsl ({ r, g, b, a }) {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h *= 60
  }
  return { h, s: s * 100, l: l * 100, a }
}

function hslToRgb ({ h, s, l, a }) {
  const hn = (((h % 360) + 360) % 360) / 360
  const sn = clamp(s, 0, 100) / 100
  const ln = clamp(l, 0, 100) / 100
  let r, g, b
  if (sn === 0) {
    r = g = b = ln
  } else {
    const hue2rgb = (p, q, t) => {
      let tn = t
      if (tn < 0) tn += 1
      if (tn > 1) tn -= 1
      if (tn < 1 / 6) return p + (q - p) * 6 * tn
      if (tn < 1 / 2) return q
      if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6
      return p
    }
    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn
    const p = 2 * ln - q
    r = hue2rgb(p, q, hn + 1 / 3)
    g = hue2rgb(p, q, hn)
    b = hue2rgb(p, q, hn - 1 / 3)
  }
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255), a }
}

function formatColor ({ r, g, b, a }) {
  if (a < 1) {
    const alphaStr = Number(a.toFixed(4)).toString()
    return `rgba(${r}, ${g}, ${b}, ${alphaStr})`
  }
  const toHex = n => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

// 复现 Stylus 百分比相对调亮/调暗语义，确保自定义配色与历史默认值零色差。
function adjustColor (raw, { spin = 0, lightenPct = 0, lightenAbs = 0, darkenPct = 0, desaturatePct = 0, alpha } = {}) {
  const parsed = parseColor(raw)
  if (!parsed) {
    if (alpha !== undefined) return `color-mix(in srgb, ${raw} ${Math.round(alpha * 100)}%, transparent)`
    if (lightenPct > 0) return `color-mix(in srgb, ${raw} ${Math.max(0, 100 - lightenPct)}%, #ffffff)`
    if (lightenAbs > 0) return `color-mix(in srgb, ${raw} ${Math.max(0, 100 - lightenAbs)}%, #ffffff)`
    if (darkenPct > 0) return `color-mix(in srgb, ${raw} ${Math.max(0, 100 - darkenPct)}%, #000000)`
    return raw
  }
  const hsl = rgbToHsl(parsed)
  if (spin) hsl.h += spin
  if (desaturatePct) hsl.s -= hsl.s * (desaturatePct / 100)
  if (darkenPct) hsl.l -= hsl.l * (darkenPct / 100)
  if (lightenPct) hsl.l += (100 - hsl.l) * (lightenPct / 100)
  if (lightenAbs) hsl.l += lightenAbs
  const rgb = hslToRgb(hsl)
  if (alpha !== undefined) rgb.a = clamp(alpha, 0, 1)
  return formatColor(rgb)
}

function toCssLength (value, unit = 'px') {
  if (value === null || value === undefined || value === '' || value === false) return null
  if (typeof value === 'number') return `${value}${unit}`
  const trimmed = String(value).trim()
  if (!trimmed) return null
  return /^-?\d+(?:\.\d+)?$/.test(trimmed) ? `${trimmed}${unit}` : trimmed
}

function toCssString (value) {
  return JSON.stringify(String(value))
}

function toCssIconContent (value, fallback) {
  const raw = value ? String(value).trim() : fallback
  // 保持 \f0c4 这类 CSS Unicode 转义不被二次转义。
  const escaped = raw.replace(/'/g, "\\'")
  return `'${escaped}'`
}

const DARK_HL_TOKENS = {
  red: '#ff5370', orange: '#f78c6c', yellow: '#ffcb6b',
  green: '#c3e88d', aqua: '#89ddff', blue: '#82aaff', purple: '#c792ea',
  deletion: '#bf42bf', addition: '#105ede'
}

const HIGHLIGHT_THEMES = {
  darker: {
    bg: '#212121', selection: '#61616150', fg: '#eeffff',
    macBorder: 'rgba(0, 0, 0, .4)', gutterColor: 'rgba(238, 255, 255, .5)', gutterBg: '#212121',
    toolsColor: 'rgba(238, 255, 255, .8)', toolsBg: '#1c1c1c', scrollbar: '#353535',
    tokens: { comment: '#969896', ...DARK_HL_TOKENS }
  },
  'pale night': {
    bg: '#292d3e', selection: '#717cb450', fg: '#a6accd',
    macBorder: 'rgba(41, 45, 62, .4)', gutterColor: 'rgba(166, 172, 205, .5)', gutterBg: '#292d3e',
    toolsColor: '#a6accd', toolsBg: '#252938', scrollbar: '#393f57',
    tokens: { comment: '#676e95', ...DARK_HL_TOKENS }
  },
  ocean: {
    bg: '#0f111a', selection: '#717cb450', fg: '#8f93a2',
    macBorder: 'rgba(15, 17, 26, .4)', gutterColor: 'rgba(143, 147, 162, .5)', gutterBg: '#0f111a',
    toolsColor: '#8f93a2', toolsBg: '#0b0d14', scrollbar: '#1e2234',
    tokens: { comment: 'rgba(101, 115, 126, .8)', ...DARK_HL_TOKENS }
  },
  light: {
    bg: '#f6f8fa', selection: '#80cbc440', fg: '#90a4ae',
    macBorder: 'rgba(144, 164, 174, .4)', gutterColor: 'rgba(144, 164, 174, .5)', gutterBg: '#f6f8fa',
    toolsColor: '#90a4ae', toolsBg: '#e6ebf1', scrollbar: '#dce4eb',
    tokens: {
      comment: 'rgba(149, 165, 166, .8)', red: '#e53935', orange: '#f76d47', yellow: '#ffb62c',
      green: '#91b859', aqua: '#39adb5', blue: '#6182b8', purple: '#7c4dff',
      deletion: '#bf42bf', addition: '#105ede'
    }
  }
}

const NOTE_LIGHT_SPECS = [
  ['default', '#777777', 0, 94, '#e1e1e1', 10, 60, '#666666', -10, 32],
  ['primary', '#6f42c1', 10, 92, '#e1c2ff', 10, 40, '#6f42c1', -10, 22],
  ['info', '#428bca', -10, 91, '#b3e5ef', 10, 50, '#31708f', -10, 32],
  ['success', '#5cb85c', 10, 90, '#d0e6be', 10, 40, '#3c763d', -10, 27],
  ['warning', '#f0ad4e', 10, 88, '#fae4cd', 10, 43, '#8a6d3b', -10, 18],
  ['danger', '#d9534f', -10, 92, '#ebcdd2', 10, 35, '#a94442', -10, 22]
]

function resolveHighlightFlags (hexoConfig, themeConfig) {
  const { syntax_highlighter: syntaxHighlighter, highlight = {}, shiki = {} } = hexoConfig || {}
  const themeShiki = themeConfig?.code_blocks?.shiki || {}
  let highlightEnable = Boolean(highlight.enable)
  const highlightLineNumber = highlight.line_number !== false
  let shikiEnable = false
  const shikiLineNumber = (shiki.line_number ?? themeShiki.line_number ?? true) !== false

  if (syntaxHighlighter) {
    highlightEnable = syntaxHighlighter === 'highlight.js'
    shikiEnable = syntaxHighlighter === 'shiki'
  }
  const wordWrap = Boolean(((highlightEnable && !highlightLineNumber) || (shikiEnable && !shikiLineNumber)) && themeConfig?.code_blocks?.word_wrap)
  return { highlightEnable, highlightLineNumber, shikiEnable, shikiLineNumber, wordWrap }
}

function resolveStyleTokens ({ hexoConfig = {}, themeConfig = {} } = {}) {
  const merged = deepMerge(defaultConfig, themeConfig)
  const rawLang = Array.isArray(hexoConfig.language) ? hexoConfig.language[0] : hexoConfig.language
  const language = String(rawLang || '').toLowerCase()
  const isTraditional = language === 'zh-tw' || language === 'zh-hk' || language === 'zh-hant'

  const defaultFontFamily = isTraditional
    ? "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', 'Source Han Sans TC', sans-serif"
    : "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Source Han Sans SC', sans-serif"
  const defaultCodeFont = isTraditional
    ? "ui-monospace, 'SF Mono', SFMono-Regular, 'Cascadia Mono', Menlo, Consolas, 'Liberation Mono', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', 'Source Han Sans TC', monospace"
    : "ui-monospace, 'SF Mono', SFMono-Regular, 'Cascadia Mono', Menlo, Consolas, 'Liberation Mono', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Source Han Sans SC', monospace"

  const tc = merged.theme_color || {}
  const tcOn = Boolean(tc.enable)
  const pickColor = (key, fallback) => (tcOn && tc[key] ? String(tc[key]).trim() : fallback)

  const themeColor = pickColor('main', '#49b1f5')
  const paginatorColor = pickColor('paginator', '#00c4b6')
  const selectionColor = pickColor('text_selection', '#00c4b6')
  const linkColor = pickColor('link_color', '#49b1f5')
  const hrColor = pickColor('hr_color', '#49b1f5')
  const codeFg = pickColor('code_foreground', '#f47466')
  const codeBg = pickColor('code_background', 'rgba(27, 31, 35, .05)')
  const tocColor = pickColor('toc_color', '#00c4b6')
  const metaColor = pickColor('meta_color', '#858585')
  const buttonHoverColor = pickColor('button_hover', '#ff7242')
  const scrollbarColor = pickColor('scrollbar_color', themeColor)
  const blockquoteBorder = pickColor('blockquote_padding_color', '#49b1f5')
  const blockquoteBg = tcOn && tc.blockquote_background_color
    ? adjustColor(String(tc.blockquote_background_color).trim(), { alpha: 0.1 })
    : adjustColor(blockquoteBorder, { alpha: 0.1 })

  const customLinkOn = Boolean(tcOn && tc.link_color)
  const articleLinkHoverLight = customLinkOn ? adjustColor(linkColor, { darkenPct: 10 }) : '#0084ff'
  const articleLinkHoverBgLight = adjustColor(linkColor, { alpha: 0.1 })
  const articleLinkDark = customLinkOn ? adjustColor(linkColor, { desaturatePct: 10, lightenPct: 8 }) : '#58a6ff'
  const articleLinkHoverDark = customLinkOn ? adjustColor(linkColor, { lightenPct: 22 }) : '#8cc4ff'
  const articleLinkHoverBgDark = customLinkOn ? adjustColor(linkColor, { alpha: 0.16 }) : 'rgba(88, 166, 255, .14)'

  const rawOffset = merged.article_style?.note?.light_bg_offset
  const lightBgOffset = typeof rawOffset === 'number' && Number.isFinite(rawOffset) ? rawOffset : 0

  const hlThemeKey = merged.code_blocks?.highlight?.theme
  const hlPalette = HIGHLIGHT_THEMES[hlThemeKey] || HIGHLIGHT_THEMES.light
  const hlFlags = resolveHighlightFlags(hexoConfig, merged)

  const rootVars = {
    '--theme-color': themeColor,
    '--theme-color-08': adjustColor(themeColor, { alpha: 0.08 }),
    '--theme-color-10': adjustColor(themeColor, { alpha: 0.1 }),
    '--theme-color-12': adjustColor(themeColor, { alpha: 0.12 }),
    '--theme-color-15': adjustColor(themeColor, { alpha: 0.15 }),
    '--theme-color-50': adjustColor(themeColor, { alpha: 0.5 }),
    '--theme-color-55': adjustColor(themeColor, { alpha: 0.55 }),
    '--theme-color-60': adjustColor(themeColor, { alpha: 0.6 }),
    '--theme-color-light-18': adjustColor(themeColor, { lightenPct: 18 }),
    '--theme-color-light-20': adjustColor(themeColor, { lightenAbs: 20 }),
    '--theme-color-light-30': adjustColor(themeColor, { lightenPct: 30 }),
    '--theme-color-light-85': adjustColor(themeColor, { lightenPct: 85 }),
    '--theme-paginator-color': paginatorColor,
    '--theme-text-selection-color': selectionColor,
    '--theme-link-color': linkColor,
    '--theme-toc-color': tocColor,
    '--code-foreground': codeFg,
    '--code-background': codeBg,
    '--blockquote-padding-color': blockquoteBorder,
    '--blockquote-bg': blockquoteBg,
    '--global-font-size': toCssLength(merged.font?.global_font_size) || '14px',
    '--code-font-size': toCssLength(merged.font?.code_font_size) || 'var(--global-font-size)',
    '--font-family': merged.font?.font_family ? String(merged.font.font_family).trim() : defaultFontFamily,
    '--code-font-family': merged.font?.code_font_family ? String(merged.font.code_font_family).trim() : defaultCodeFont,
    '--index-top-img-height': toCssLength(merged.home?.top_img_height) || '100vh',
    '--index-site-info-top': toCssLength(merged.home?.site_info_top, '%') || '43%',
    '--layout-max-width': toCssLength(merged.layout?.max_width) || '1200px',
    '--rightside-bottom': toCssLength(merged.rightside?.bottom) || '40px',
    '--hr-icon': toCssIconContent(merged.appearance?.hr_icon?.icon, '\\f0c4'),
    '--hr-icon-top': toCssLength(merged.appearance?.hr_icon?.offset_top) || '-10px',
    '--title-prefix-icon': toCssIconContent(merged.article_style?.beautify?.title_prefix_icon, '\\f0c1'),
    '--title-prefix-icon-color': merged.article_style?.beautify?.title_prefix_icon_color
      ? String(merged.article_style.beautify.title_prefix_icon_color).trim()
      : '#f47466',
    '--hr-border': adjustColor(hrColor, { lightenPct: 50 }),
    '--hr-before-color': adjustColor(hrColor, { lightenPct: 30 }),
    '--card-meta': metaColor,
    '--btn-hover-color': buttonHoverColor,
    '--btn-bg': themeColor,
    '--text-bg-hover': adjustColor(themeColor, { alpha: 0.7 }),
    '--pseudo-hover': buttonHoverColor,
    '--scrollbar-color': scrollbarColor,
    '--default-bg-color': themeColor,
    '--article-link-color': linkColor,
    '--article-link-hover-color': articleLinkHoverLight,
    '--article-link-hover-bg': articleLinkHoverBgLight,
    '--radius-scale': merged.appearance?.rounded_corners === false ? '0' : '1',
    '--echarts-height': toCssLength(merged.charts?.echarts?.height, 'px') || '400px',
    '--hl-color': hlPalette.fg,
    '--hl-bg': hlPalette.bg,
    '--hl-selection': hlPalette.selection,
    '--hl-mac-border': hlPalette.macBorder,
    '--hltools-bg': hlPalette.toolsBg,
    '--hltools-color': hlPalette.toolsColor,
    '--hlnumber-bg': hlPalette.gutterBg,
    '--hlnumber-color': hlPalette.gutterColor,
    '--hlscrollbar-bg': hlPalette.scrollbar,
    '--hlexpand-bg': `linear-gradient(180deg, ${adjustColor(hlPalette.bg, { alpha: 0.6 })}, ${adjustColor(hlPalette.bg, { alpha: 0.9 })})`
  }

  if (hlFlags.highlightEnable && hlThemeKey !== false) {
    for (const [token, value] of Object.entries(hlPalette.tokens)) {
      rootVars[`--hl-token-${token}`] = value
    }
  }

  if (lightBgOffset !== 0) {
    for (const [type, border, spin1, l1, mBorder, spin2, l2] of NOTE_LIGHT_SPECS) {
      rootVars[`--note-${type}-bg`] = adjustColor(border, { spin: spin1, lightenPct: clamp(l1 + lightBgOffset, 0, 100) })
      rootVars[`--note-modern-${type}-bg`] = adjustColor(mBorder, { spin: spin2, lightenPct: clamp(l2 + lightBgOffset * 4, 0, 100) })
    }
  }

  const noteRadius = merged.article_style?.note?.border_radius
  if (typeof noteRadius === 'number' && Number.isFinite(noteRadius)) {
    rootVars['--note-border-radius'] = `${noteRadius}px`
  }

  const heightLimit = merged.code_blocks?.height_limit
  if (heightLimit && heightLimit !== false) {
    rootVars['--code-height-limit'] = toCssLength(heightLimit, 'px')
  }

  const darkVars = {
    '--article-link-color': articleLinkDark,
    '--article-link-hover-color': articleLinkHoverDark,
    '--article-link-hover-bg': articleLinkHoverBgDark
  }

  return { merged, hlFlags, hlThemeKey, rootVars, darkVars }
}

function buildDynamicRules ({ merged, hlFlags }) {
  const rules = []
  const rounded = merged.appearance?.rounded_corners !== false
  const siteNameFont = merged.font?.title_family ? String(merged.font.title_family).trim() : null
  const svgIcons = merged.icons?.mode !== 'font'
  const maskStyle = maskUri => `content: ''; background-color: currentColor; -webkit-mask: ${maskUri} no-repeat center / contain; mask: ${maskUri} no-repeat center / contain;`

  // 文章版权角标与折叠块三角箭头：svg 模式下改用 SVG mask，无需加载 Font Awesome 字体。
  if (svgIcons) {
    const copyrightMask = toMaskDataUri(resolveFaUnicode('\\f1f9'))
    if (copyrightMask) {
      rules.push(`#post .post-copyright:before { top: 10px; width: 1em; height: 1em; ${maskStyle(copyrightMask)} }`)
    }
    const caretMask = toMaskDataUri(resolveFaUnicode('\\f0d7'))
    if (caretMask) {
      rules.push(`.toggle > .toggle-button::before { width: 0.7em; height: 1em; vertical-align: -0.15em; ${maskStyle(caretMask)} }`)
    }
  } else {
    rules.push("#post .post-copyright:before { top: 2px; font-weight: 600; font-family: 'Font Awesome 7 Free', 'Font Awesome 6 Free'; text-rendering: auto; -webkit-font-smoothing: antialiased; content: '\\f1f9'; }")
    rules.push(".toggle > .toggle-button::before { font-weight: 600; font-family: 'Font Awesome 7 Free', 'Font Awesome 6 Free'; text-rendering: auto; -webkit-font-smoothing: antialiased; content: '\\f0d7'; }")
  }

  if (!merged.post?.copy?.enable) {
    rules.push('body { user-select: none; -webkit-user-select: none; }')
  }
  if (merged.appearance?.background) {
    rules.push('#web_bg { position: fixed; z-index: -999; width: 100%; height: 100%; background-attachment: local; background-position: center; background-size: cover; background-repeat: no-repeat; }')
  }
  if (siteNameFont) {
    rules.push(`#site-title, #site-subtitle, .site-name, #aside-content .author-info-name, #aside-content .author-info-description { font-family: ${siteNameFont}; }`)
    if (merged.error_404?.enable) {
      rules.push(`.type-404 .error-content .error-info { font-family: ${siteNameFont}; }`)
    }
  }
  if (rounded) {
    rules.push('.button--animated { border-radius: 5px; overflow: hidden; }')
    rules.push('#nav .menus_items .menus_item .menus_item_child li:first-child { border-top-left-radius: 5px; border-top-right-radius: 5px; }')
    rules.push('#nav .menus_items .menus_item .menus_item_child li:last-child { border-bottom-right-radius: 5px; border-bottom-left-radius: 5px; }')
  }
  if (merged.appearance?.hr_icon?.enable) {
    const beautifyHr = merged.article_style?.beautify?.enable
      ? (merged.article_style.beautify.field === 'site' ? ', .container hr' : ', .container.post-content hr')
      : ''
    const hrSelectors = `.custom-hr${beautifyHr}`
    const hrHoverBefore = hrSelectors.split(', ').map(s => `${s}:hover::before`).join(', ')
    const hrBefore = hrSelectors.split(', ').map(s => `${s}::before`).join(', ')
    const hrMask = svgIcons ? toMaskDataUri(resolveFaUnicode(merged.appearance.hr_icon.icon || '\\f0c4')) : null
    const hrGlyph = hrMask
      ? `width: 1em; height: 1em; ${maskStyle(hrMask)}`
      : (svgIcons
        ? 'content: var(--hr-icon); font-weight: 600;'
        : "content: var(--hr-icon); font-weight: 600; font-family: 'Font Awesome 7 Free', 'Font Awesome 6 Free'; text-rendering: auto; -webkit-font-smoothing: antialiased;")
    rules.push(`${hrSelectors} { width: calc(100% - 4px); }
${hrHoverBefore} { left: calc(95% - 20px); }
${hrBefore} { position: absolute; top: var(--hr-icon-top); left: 5%; z-index: 1; color: var(--hr-before-color); font-size: 20px; line-height: 1; transition: all 1s ease-in-out; display: inline-block; ${hrGlyph} }`)
  }
  if (merged.appearance?.enter_transitions) {
    rules.push(`#content-inner, #footer { animation: bottom-top 1s; }
#page-header:not(.full_page), #page-header.full_page #nav.show { animation: header-effect 1s; }
#site-title, #site-subtitle { animation: titleScale 1s; }
#web_bg.bg-animation { animation: to_show 4s; }
#sidebar-menus.open > :nth-child(1) { animation: sidebarItem 0.2s; }
#sidebar-menus.open > :nth-child(2) { animation: sidebarItem 0.4s; }
#sidebar-menus.open > :nth-child(3) { animation: sidebarItem 0.6s; }
#sidebar-menus.open > :nth-child(4) { animation: sidebarItem 0.8s; }`)
  }
  if (merged.avatar?.effect === true) {
    rules.push('.avatar-img { animation: avatar_turn_around 2s linear infinite; }')
  }

  // 主布局宽度与侧栏位置。
  if (merged.layout?.max_width) {
    rules.push('@media screen and (min-width: 2000px) { .layout { max-width: max(60%, var(--layout-max-width)); } }')
  } else {
    rules.push('@media screen and (min-width: 2000px) { .layout { max-width: 60%; } }')
  }
  if (merged.aside?.position === 'left') {
    rules.push('@media screen and (min-width: 900px) { .layout > div:first-child { order: 2; } #aside-content { padding-right: 15px; } }')
  } else {
    rules.push('@media screen and (min-width: 900px) { #aside-content { padding-left: 15px; } }')
  }
  if (merged.aside?.mobile === false) {
    rules.push('@media screen and (max-width: 768px) { #aside-content .card-widget:not(#card-toc) { display: none; } }')
  }

  const sortOrderMap = [
    ['card_recent_post', '.card-recent-post'],
    ['card_newest_comments', '#card-newest-comments'],
    ['card_categories', '.card-categories'],
    ['card_tags', '.card-tags'],
    ['card_archives', '.card-archives'],
    ['card_webinfo', '.card-webinfo']
  ]
  for (const [cardKey, selector] of sortOrderMap) {
    const order = merged.aside?.[cardKey]?.sort_order
    if (order !== null && order !== undefined && order !== '') {
      rules.push(`.page ${selector} { order: ${order}; }`)
    }
  }

  // 页头与文章元信息。
  if (merged.appearance?.mask?.header) {
    rules.push("#page-header:not(.not-top-img)::before { position: absolute; width: 100%; height: 100%; background-color: var(--mark-bg); content: ''; }")
  }
  if (merged.post_meta?.post?.position === 'center') {
    rules.push('#page-header #post-info { top: calc(50% + 30px); padding: 0 8%; text-align: center; transform: translateY(-50%); } @media screen and (max-width: 768px) { #page-header #post-info { padding: 0 15px; } }')
  } else {
    rules.push('#page-header #post-info { bottom: 30px; } #page-header #post-info > * { margin: 0 auto; padding: 0 15px; max-width: 1200px; } @media screen and (min-width: 768px) and (max-width: 1300px) { #page-header #post-info > * { padding: 0 30px; } } @media screen and (min-width: 2000px) { #page-header #post-info > * { max-width: 70%; } }')
  }
  if (merged.post_meta?.post?.label) {
    rules.push('#post-info #post-meta .post-meta-label { margin-right: 4px; }')
  } else {
    rules.push('#post-info #post-meta .post-meta-label { display: none; }')
  }
  if (merged.post_meta?.post?.date_format === 'relative') {
    rules.push('#post-info #post-meta time { display: none; }')
  }

  // 首页文章卡片布局。
  const indexLayout = merged.home?.layout || 1
  const indexCoverEnable = Boolean(merged.cover?.index_enable)
  if (indexLayout === 6 || indexLayout === 7) {
    rules.push('#recent-posts .recent-post-item { display: inline-block; width: calc(100% / 2 - 8px); vertical-align: top; } @media screen and (max-width: 768px) { #recent-posts .recent-post-item { width: 100%; } } @media screen and (min-width: 2000px) { #recent-posts .recent-post-item { width: calc(100% / 3 - 8px); } }')
  }
  if (indexLayout === 1 || indexLayout === 2 || indexLayout === 3) {
    rules.push('#recent-posts .recent-post-item { display: flex; flex-direction: row; align-items: center; height: 16.8em; } @media screen and (max-width: 768px) { #recent-posts .recent-post-item { flex-direction: column; height: auto; } } @media screen and (min-width: 2000px) { #recent-posts .recent-post-item { height: 18.8em; } }')
    rules.push('#recent-posts .recent-post-item .post_cover { width: 42%; height: 100%; } #recent-posts .recent-post-item .post_cover.right { order: 1; } @media screen and (max-width: 768px) { #recent-posts .recent-post-item .post_cover.right { order: 0; } }')
    rules.push('#recent-posts .recent-post-item > .recent-post-info { padding: 0 40px; width: 58%; } #recent-posts .recent-post-item > .recent-post-info.no-cover { width: 100%; }')
  }
  if (indexLayout !== 5 && indexLayout !== 7) {
    rules.push('@media screen and (max-width: 768px) { #recent-posts .recent-post-item .post_cover { width: 100%; height: 230px; } }')
  }
  if (indexLayout >= 4 && indexLayout <= 7) {
    const coverH = (indexLayout === 5 || indexLayout === 7) ? '17em' : '230px'
    rules.push(`#recent-posts .recent-post-item .post_cover { width: 100%; height: ${coverH}; }`)
    rules.push('#recent-posts .recent-post-item > .recent-post-info { padding: 30px 30px 25px; } #recent-posts .recent-post-item > .recent-post-info.no-cover { padding: 35px 30px; }')
  }
  if ((indexLayout === 5 || indexLayout === 7) && indexCoverEnable) {
    rules.push('#recent-posts .recent-post-item .post_cover { position: absolute; inset: 0; height: auto; }')
    rules.push("#recent-posts .recent-post-item .post_cover::before { position: absolute; z-index: 1; width: 100%; height: 100%; background-color: rgba(18, 18, 18, .3); background-image: linear-gradient(180deg, rgba(0, 0, 0, .55) 0%, rgba(0, 0, 0, .35) 45%, rgba(0, 0, 0, .68) 100%); content: ''; -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); }")
    rules.push('#recent-posts .recent-post-item > .recent-post-info:not(.no-cover) { position: relative; z-index: 2; display: flex; flex-direction: column; justify-content: center; width: 100%; min-height: 17em; color: var(--text-highlight-color); text-shadow: 0 1px 3px rgba(0, 0, 0, .5); --text-highlight-color: rgba(255, 255, 255, 1); --card-meta: rgba(255, 255, 255, .7); }')
  }
  if (merged.post_meta?.page?.label) {
    rules.push('#recent-posts .recent-post-item > .recent-post-info > .article-meta-wrap .article-meta-label { padding-right: 4px; }')
  } else {
    rules.push('#recent-posts .recent-post-item > .recent-post-info > .article-meta-wrap .article-meta-label { display: none; }')
  }
  if (merged.post_meta?.page?.date_format === 'relative') {
    rules.push('#recent-posts .recent-post-item > .recent-post-info > .article-meta-wrap time { display: none; }')
  }

  // 页脚遮罩与导航布局。
  if (merged.footer?.bg !== false && merged.appearance?.mask?.footer) {
    rules.push("#footer::before { position: absolute; width: 100%; height: 100%; background-color: var(--mark-bg); content: ''; }")
  }
  if (merged.footer?.nav) {
    rules.push('#footer .footer-other { padding: 10px 8px; background-color: rgba(0, 0, 0, .1); } #footer .footer-other .copyright, #footer .footer-other .framework-info, #footer .footer-other .footer_custom_text { font-size: .9em; }')
  } else {
    rules.push('#footer .footer-other .framework-info { display: block; }')
  }

  // 正文排版与标题美化。
  if (merged.appearance?.text_align_justify) {
    rules.push('.container { text-align: justify; }')
  }
  if (merged.post?.anchor?.click_to_scroll) {
    rules.push('.container :is(h1, h2, h3, h4, h5, h6) { width: fit-content; } .container :is(h1, h2, h3, h4, h5, h6) a:not(.headerlink):not(.header-anchor) { position: relative; z-index: 10; } .container :is(h1, h2, h3, h4, h5, h6) :is(a.headerlink, a.header-anchor) { position: absolute; inset: 0; width: 100%; height: 100%; }')
  }
  if (merged.article_style?.beautify?.enable) {
    const scope = merged.article_style.beautify.field === 'site' ? '.container' : '.container.post-content'
    const headings = [['h1', 20], ['h2', 18], ['h3', 16], ['h4', 14], ['h5', 12], ['h6', 12]]
    const headingCss = headings.map(([h, fs]) =>
      `${scope} ${h} { padding-left: ${fs + 8}px; } ${scope} ${h}::before { font-size: ${fs - 2}px; } ${scope} ${h}:hover { padding-left: ${fs + 12}px; }`
    ).join('\n')
    const titleMask = svgIcons ? toMaskDataUri(resolveFaUnicode(merged.article_style.beautify.title_prefix_icon || '\\f0c1')) : null
    const titleBefore = titleMask
      ? `position: absolute; top: 50%; left: 0; width: 1em; height: 1em; margin-top: -0.5em; color: var(--title-prefix-icon-color); line-height: 1; transition: all .2s ease-out; display: inline-block; ${maskStyle(titleMask)}`
      : (svgIcons
        ? 'position: absolute; top: calc(50% - 7px); left: 0; color: var(--title-prefix-icon-color); content: var(--title-prefix-icon); line-height: 1; transition: all .2s ease-out; display: inline-block; font-weight: 600;'
        : "position: absolute; top: calc(50% - 7px); left: 0; color: var(--title-prefix-icon-color); content: var(--title-prefix-icon); line-height: 1; transition: all .2s ease-out; display: inline-block; font-weight: 600; font-family: 'Font Awesome 7 Free', 'Font Awesome 6 Free'; text-rendering: auto; -webkit-font-smoothing: antialiased;")
    rules.push(`${scope} :is(h1, h2, h3, h4, h5, h6) { transition: all .2s ease-out; }
${scope} :is(h1, h2, h3, h4, h5, h6)::before { ${titleBefore} }
${scope} :is(h1, h2, h3, h4, h5, h6):hover::before { color: var(--theme-color); }
${headingCss}
${scope} :is(ol, ul) p { margin: 0 0 8px; }
${scope} li::marker { color: var(--theme-color); font-weight: 600; font-size: 1.05em; }
${scope} li:hover::marker { color: var(--pseudo-hover); }
${scope} ul > li { list-style-type: circle; }
${scope} hr { position: relative; margin: 40px auto; border: 2px dashed var(--hr-border); }`)
  }
  if (merged.article_style?.note?.icons) {
    const noteIcons = [
      ['default', '\\f0a9'], ['primary', '\\f055'], ['info', '\\f05a'],
      ['success', '\\f058'], ['warning', '\\f06a'], ['danger', '\\f056']
    ]
    if (svgIcons) {
      const typedSelector = noteIcons.map(([t]) => `.note.${t}:not(.no-icon):not(.icon-padding)`).join(', ')
      const typedBefore = noteIcons.map(([t]) => `.note.${t}:not(.no-icon):not(.icon-padding)::before`).join(', ')
      const iconRules = noteIcons.map(([t, code]) => {
        const uri = toMaskDataUri(resolveFaUnicode(code))
        return `.note.${t}:not(.no-icon):not(.icon-padding)::before { -webkit-mask-image: ${uri}; mask-image: ${uri}; } .note.${t}:not(.no-icon):not(.icon-padding):not(.modern)::before { color: var(--note-${t}-text); }`
      }).join('\n')
      rules.push(`.note :is(h2, h3, h4, h5, h6) { margin-top: 3px; }
${typedSelector} { padding-left: 3em; }
${typedBefore} { position: absolute; top: 50%; left: .8em; width: 1em; height: 1em; transform: translateY(-50%); font-size: larger; display: inline-block; content: ''; background-color: currentColor; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat; -webkit-mask-position: center; mask-position: center; -webkit-mask-size: contain; mask-size: contain; }
${iconRules}`)
    } else {
      const typedSelector = noteIcons.map(([t]) => `.note.${t}:not(.no-icon):not(.icon-padding)`).join(', ')
      const typedBefore = noteIcons.map(([t]) => `.note.${t}:not(.no-icon):not(.icon-padding)::before`).join(', ')
      const iconRules = noteIcons.map(([t, code]) =>
        `.note.${t}:not(.no-icon):not(.icon-padding)::before { content: '${code}'; } .note.${t}:not(.no-icon):not(.icon-padding):not(.modern)::before { color: var(--note-${t}-text); }`
      ).join('\n')
      rules.push(`.note :is(h2, h3, h4, h5, h6) { margin-top: 3px; }
${typedSelector} { padding-left: 3em; }
${typedBefore} { position: absolute; top: calc(50% - .95em); left: .8em; font-size: larger; display: inline-block; font-weight: 600; font-family: 'Font Awesome 7 Free', 'Font Awesome 6 Free'; text-rendering: auto; -webkit-font-smoothing: antialiased; }
${iconRules}`)
    }
  } else {
    rules.push('.note :is(h2, h3, h4, h5, h6) { margin-top: 0; }')
  }

  // 代码块交互与工具栏布局。
  const macStyle = Boolean(merged.code_blocks?.mac_style)
  const shrinkEnabled = merged.code_blocks?.shrink !== 'none'
  if (hlFlags.shikiEnable) {
    const shikiBg = merged.code_blocks?.shiki?.background || {}
    if (shikiBg.light) {
      rules.push(`.container figure.highlight.shiki, .container pre.shiki { --hl-bg: ${String(shikiBg.light).trim()}; }`)
    }
    if (shikiBg.dark) {
      rules.push(`[data-theme='dark'] .container figure.highlight.shiki, [data-theme='dark'] .container pre.shiki { --hl-bg: ${String(shikiBg.dark).trim()}; }`)
    }
  }
  if (hlFlags.wordWrap) {
    rules.push('.container pre, .container figure.highlight { counter-reset: line; white-space: pre-wrap; }')
    rules.push('.container figure.highlight .line::before { display: inline-block; padding: 0 6px 0 0; min-width: 30px; color: var(--hlnumber-color); content: counter(line); counter-increment: line; text-align: left; }')
  }
  if (!macStyle) {
    rules.push('.container .highlight-tools > .mac-style { margin: 0; }')
  } else {
    rules.push('.container figure.highlight { margin: 0 0 24px; border-radius: 8px; box-shadow: 0 5px 10px 0 var(--hl-mac-border); -webkit-transform: translateZ(0); }')
    rules.push('.container figure.highlight .highlight-tools .mac-style { display: flex; padding: 3px; } .container figure.highlight .highlight-tools .mac-style > * { margin-right: 8px; width: 12px; height: 12px; border-radius: 50%; } .container figure.highlight .highlight-tools .mac-style > :last-child { margin-right: 5px; } .container figure.highlight .highlight-tools .mac-style .mac-close { background: #fc625d; } .container figure.highlight .highlight-tools .mac-style .mac-minimize { background: #fdbc40; } .container figure.highlight .highlight-tools .mac-style .mac-maximize { background: #35cd4b; }')
    if (shrinkEnabled) {
      rules.push('.container figure.highlight .highlight-tools > :nth-child(2) { order: 8; } .container figure.highlight .highlight-tools.closed .expand { transform: rotate(90deg); }')
    }
  }
  if (merged.code_blocks?.language) {
    rules.push('.container .highlight-tools { margin-right: auto; }')
  } else if (!macStyle && shrinkEnabled) {
    rules.push('.container .highlight-tools > :nth-child(2) { margin-right: auto; }')
  } else {
    rules.push('.container .highlight-tools > :nth-child(1) { margin-right: auto; }')
  }

  // 评论与第三方组件开关。
  if (merged.comments?.use) {
    if (merged.comments?.text) {
      rules.push('#post-comment .comment-head .comment-switch { float: right; margin: 2px auto 0; padding: 4px 16px; width: max-content; border-radius: 8px; background: #f6f8fa; }')
      if (merged.darkmode?.enable || merged.darkmode?.default === 'dark') {
        rules.push("[data-theme='dark'] #post-comment .comment-switch { background: #2c2c2c !important; }")
      }
    } else {
      rules.push('#post-comment .comment-head .comment-switch { vertical-align: middle; } #post-comment .comment-head .comment-switch > span { display: none; }')
    }
    rules.push('#waline-wrap { --waline-font-size: 1.1em; --waline-theme-color: var(--btn-bg); --waline-active-color: var(--btn-hover-color); } #waline-wrap .wl-comment-actions > button:not(:last-child) { padding-right: 4px; }')
  }
  if (merged.comments?.waline?.bg) {
    const bgUrl = toCssString(String(merged.comments.waline.bg).trim())
    rules.push(`#waline-wrap textarea { background: url(${bgUrl}) 100% 100% no-repeat; } #waline-wrap textarea:focus { background-image: none; }`)
  }
  if (merged.charts?.mermaid?.enable) {
    if (merged.charts.mermaid.zoom_pan) {
      rules.push('.mermaid-wrap > svg, .mermaid-wrap .mermaid-svg > svg { cursor: grab; -webkit-user-select: none; user-select: none; touch-action: none; } .mermaid-wrap > svg:active, .mermaid-wrap .mermaid-svg > svg:active { cursor: grabbing; }')
    }
    if (merged.charts.mermaid.code_write) {
      rules.push('pre > code.mermaid, pre > code.language-mermaid { display: none; }')
    }
  }
  if (merged.math?.hide_scrollbar) {
    rules.push('.katex-display, mjx-container { scrollbar-width: none; } .katex-display::-webkit-scrollbar, mjx-container::-webkit-scrollbar { display: none; }')
  }

  return rules.join('\n')
}

function buildImportList ({ merged, hlFlags, hlThemeKey }) {
  const imports = [
    'base/reset.css',
    'base/tokens.css',
    'global/utilities.css',
    'global/index.css',
    'global/loading.css',
    'global/motion.css',
    'highlight/base.css'
  ]

  if (merged.code_blocks?.height_limit) imports.push('highlight/height-limit.css')
  if (merged.code_blocks?.fullpage) imports.push('highlight/fullpage.css')
  if (hlFlags.highlightEnable && hlThemeKey !== false) imports.push('highlight/hljs.css')
  if (hlFlags.shikiEnable) imports.push('highlight/shiki.css')

  if (merged.error_404?.enable) imports.push('page/404.css')
  imports.push(
    'page/archives.css',
    'page/categories.css',
    'page/common.css',
    'page/flink.css',
    'page/homepage.css',
    'page/shuoshuo.css',
    'page/tags.css',
    'layout/aside.css',
    'layout/footer.css',
    'layout/head.css',
    'layout/pagination.css',
    'layout/post.css',
    'layout/rightside.css',
    'layout/sidebar.css',
    'layout/third-party.css'
  )

  if (merged.article_style?.link?.enable) {
    imports.push('features/article-link.css')
    if (merged.article_style.link.external_icon) imports.push('features/article-link-external.css')
  }
  if (merged.rightside?.scroll_percent) imports.push('features/rightside-percent.css')
  if (merged.comments?.use) imports.push('layout/comments.css')
  if (merged.comments?.artalk?.vote) imports.push('features/artalk-vote.css')
  if (merged.charts?.echarts?.enable) imports.push('layout/echarts.css')
  if (merged.charts?.mermaid?.enable) {
    imports.push('features/mermaid.css')
    if (merged.charts.mermaid.open_in_new_tab) imports.push('features/mermaid-open-btn.css')
  }
  if (merged.charts?.chartjs?.enable) imports.push('features/chartjs.css')
  if (merged.appearance?.preloader) imports.push('layout/loading.css')
  if (merged.encrypt?.enable !== false) imports.push('features/encrypt.css')
  if (merged.post?.related?.enable) imports.push('layout/relatedposts.css')
  if (merged.post?.reward?.enable) imports.push('layout/reward.css')

  imports.push(
    'tags/button.css',
    'tags/gallery.css',
    'tags/hexo.css',
    'tags/hide.css',
    'tags/inline-img.css',
    'tags/label.css',
    'tags/note.css',
    'tags/series.css',
    'tags/tabs.css',
    'tags/timeline.css'
  )

  if (merged.darkmode?.enable || merged.darkmode?.default === 'dark') imports.push('mode/darkmode.css')
  if (merged.post?.readmode) imports.push('mode/readmode.css')
  if (merged.search?.use) {
    imports.push('search/index.css')
    if (['minisearch', 'fuse', 'pagefind'].includes(merged.search.use)) {
      imports.push('search/client-search.css')
    }
  }

  return imports
}

function formatVarBlock (selector, vars) {
  const entries = Object.entries(vars)
  if (!entries.length) return ''
  return `${selector} {\n${entries.map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`
}

function compileStyles ({ hexoConfig = {}, themeConfig = {}, stylesDir = DEFAULT_STYLES_DIR } = {}) {
  const ctx = resolveStyleTokens({ hexoConfig, themeConfig })
  const imports = buildImportList(ctx)
  const development = Boolean(ctx.merged.cdn?.development)
  const darkEnabled = Boolean(ctx.merged.darkmode?.enable || ctx.merged.darkmode?.default === 'dark')

  // 按严格层叠顺序拼接静态模块与配置生成的动态规则，确保 darkmode 与 shiki 自然覆写 :root。
  const chunks = []
  for (const file of imports) {
    chunks.push(fs.readFileSync(path.join(stylesDir, file), 'utf8'))
    if (file === 'base/tokens.css') chunks.push(formatVarBlock(':root', ctx.rootVars))
    if (file === 'mode/darkmode.css' && darkEnabled) chunks.push(formatVarBlock("[data-theme='dark']", ctx.darkVars))
  }
  const dynamicRules = buildDynamicRules(ctx)
  if (dynamicRules) chunks.push(dynamicRules)

  const result = esbuild.transformSync(chunks.join('\n'), {
    loader: 'css',
    sourcefile: 'index.css',
    minify: !development,
    sourcemap: development ? 'inline' : false,
    target: CSS_TARGETS,
    legalComments: 'none',
    banner: '/*! Dragonfly | Apache-2.0；原作者与第三方许可见随附 licenses/dragonfly/NOTICE。 */'
  })

  return {
    css: result.code,
    warnings: result.warnings,
    imports
  }
}

module.exports = {
  adjustColor,
  compileStyles,
  parseColor,
  resolveStyleTokens
}
