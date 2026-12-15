// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
// 包管理器适配层：优先使用 pnpm，缺失时自动回退到 npm（可通过 DRAGONFLY_PM=npm|pnpm 覆盖）。
'use strict'

const path = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')

const themeRoot = path.resolve(__dirname, '..')
let cachedPm = null

const isExecutable = command => {
  const result = spawnSync(command, ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' })
  return result.status === 0
}

const detectPackageManager = () => {
  const forced = String(process.env.DRAGONFLY_PM || '').trim().toLowerCase()
  if (forced === 'pnpm' || forced === 'npm') return forced
  if (cachedPm) return cachedPm
  if (isExecutable('pnpm')) {
    cachedPm = 'pnpm'
  } else {
    cachedPm = 'npm'
  }
  return cachedPm
}

const parsePackFilename = output => {
  const text = String(output || '').trim()
  const jsonStart = text.search(/^[\[{]/m)
  const payload = jsonStart >= 0 ? text.slice(jsonStart) : text
  const parsed = JSON.parse(payload)
  const item = Array.isArray(parsed) ? parsed[0] : parsed
  const filename = item?.filename || Object.values(parsed || {})[0]?.filename
  if (!filename) throw new Error(`Unable to parse pack archive filename from output: ${text}`)
  return path.basename(filename)
}

const packArchive = (cwd, destination, { env = process.env } = {}) => {
  const pm = detectPackageManager()
  const args = pm === 'pnpm'
    ? ['pack', '--json', '--skip-manifest-obfuscation', '--pack-destination', destination]
    : ['pack', '--ignore-scripts', '--json', '--pack-destination', destination]
  const stdout = execFileSync(pm, args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32'
  })
  return { pm, filename: parsePackFilename(stdout) }
}

const installProduction = (cwd, { ignoreScripts = false, hoist = false, inheritStdio = false, env = process.env } = {}) => {
  const pm = detectPackageManager()
  const args = pm === 'pnpm'
    ? [
        'install',
        '--prod',
        '--config.lockfile=false',
        '--config.minimum-release-age=0',
        ...(hoist ? ['--config.shamefully-hoist=true'] : []),
        ...(ignoreScripts ? ['--ignore-scripts'] : [])
      ]
    : ['install', '--omit=dev', '--no-package-lock', '--no-audit', '--no-fund', ...(ignoreScripts ? ['--ignore-scripts'] : [])]
  return execFileSync(pm, args, {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 300000,
    stdio: inheritStdio ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32'
  })
}

const runScript = (cwd, scriptName, { inheritStdio = true, env = process.env } = {}) => {
  const pm = detectPackageManager()
  const args = scriptName === 'test' ? ['test'] : ['run', scriptName]
  return execFileSync(pm, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: inheritStdio ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32'
  })
}

module.exports = {
  detectPackageManager,
  parsePackFilename,
  packArchive,
  installProduction,
  runScript
}

if (require.main === module) {
  const action = process.argv[2]
  if (action === 'install-prod') {
    installProduction(themeRoot, { inheritStdio: true })
  } else if (action === 'test') {
    runScript(themeRoot, 'test', { inheritStdio: true })
  } else {
    console.error(`Unknown pm action: ${action}`)
    process.exit(1)
  }
}
