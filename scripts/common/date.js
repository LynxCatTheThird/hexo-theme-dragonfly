// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
'use strict'

const pad2 = n => String(n).padStart(2, '0')
const pad4 = n => (n < 0 ? '-' + String(-n).padStart(4, '0') : String(n).padStart(4, '0'))

const NAIVE_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?$/

const parseUtcTimestamp = input => {
  if (input == null || input === '') return NaN
  if (input instanceof Date) return input.getTime()
  if (typeof input === 'number') return Number.isFinite(input) ? input : NaN
  const str = String(input).trim()
  if (!str) return NaN
  const naive = NAIVE_ISO_RE.exec(str)
  if (naive) {
    const [, y, mo, d, h = '0', mi = '0', s = '0', msRaw = '0'] = naive
    const ms = Number(msRaw.slice(0, 3).padEnd(3, '0'))
    return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), ms)
  }
  return Date.parse(str)
}

const getZoneOffsetMinutes = (utcMs, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(utcMs))
  const map = {}
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = Number(part.value)
  }
  const zonedAsUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second)
  return Math.round((zonedAsUtc - utcMs) / 60000)
}

const formatOffset = minutes => {
  if (minutes === 0) return 'Z'
  const sign = minutes >= 0 ? '+' : '-'
  const abs = Math.abs(minutes)
  return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`
}

/**
 * 将已解析为 UTC 墙钟时间的日期按站点时区附加偏移量输出 ISO 8601 字符串。
 */
const formatDateInTimezone = (input, timezone) => {
  const ms = parseUtcTimestamp(input)
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  if (!timezone) return d.toISOString()

  try {
    // 使用两次迭代求固定点，准确处理夏令时切换边界。
    let offset = getZoneOffsetMinutes(ms, timezone)
    offset = getZoneOffsetMinutes(ms - offset * 60000, timezone)
    return `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}${formatOffset(offset)}`
  } catch {
    return d.toISOString()
  }
}

module.exports = { formatDateInTimezone }
