// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
// 包管理器适配层：优先使用 pnpm，缺失时自动回退到 npm（可通过 DRAGONFLY_PM=npm|pnpm 覆盖）。
'use strict'

const crypto = require('node:crypto')
const fs = require('node:fs')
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

const computeProdDepsHash = cwd => {
  const pkgPath = path.join(cwd, 'package.json')
  if (!fs.existsSync(pkgPath)) return null
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  const deps = pkg.dependencies || {}
  const hash = crypto.createHash('sha256').update(JSON.stringify(deps)).digest('hex')
  return { deps, hash }
}

const isProdDepsUpToDate = cwd => {
  const info = computeProdDepsHash(cwd)
  if (!info) return false
  const stampPath = path.join(cwd, 'node_modules', '.dragonfly-prod-deps.hash')
  if (!fs.existsSync(stampPath)) return false
  if (fs.readFileSync(stampPath, 'utf8').trim() !== info.hash) return false
  return Object.keys(info.deps).every(dep => fs.existsSync(path.join(cwd, 'node_modules', dep)))
}

const writeProdDepsStamp = cwd => {
  const info = computeProdDepsHash(cwd)
  if (!info) return
  const nmDir = path.join(cwd, 'node_modules')
  if (!fs.existsSync(nmDir)) return
  fs.writeFileSync(path.join(nmDir, '.dragonfly-prod-deps.hash'), info.hash + '\n', 'utf8')
}

const installProduction = (cwd, { ignoreScripts = false, hoist = false, inheritStdio = false, force = false, env = process.env } = {}) => {
  if (!force && !hoist && isProdDepsUpToDate(cwd)) {
    return ''
  }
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
  const out = execFileSync(pm, args, {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 300000,
    stdio: inheritStdio ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32'
  })
  writeProdDepsStamp(cwd)
  return out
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
    installProduction(themeRoot, { inheritStdio: true, force: process.argv.includes('--force') })
  } else if (action === 'test') {
    runScript(themeRoot, 'test', { inheritStdio: true })
  } else {
    console.error(`Unknown pm action: ${action}`)
    process.exit(1)
  }
}
