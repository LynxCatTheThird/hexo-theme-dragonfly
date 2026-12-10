// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
// 以 plugins.yml 为唯一真相源，校验或同步 package.json 中的重叠第三方版本。
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')

const loadPluginsYaml = content => {
  try {
    return require('js-yaml').load(content)
  } catch {
    const result = {}
    let current = null
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.replace(/\s+#.*$/, '')
      if (!line.trim() || line.trim().startsWith('#')) continue
      const top = line.match(/^([A-Za-z0-9_]+):\s*$/)
      if (top) {
        current = {}
        result[top[1]] = current
        continue
      }
      const child = line.match(/^\s+([A-Za-z0-9_]+):\s*(.+?)\s*$/)
      if (child && current) {
        let value = child[2].replace(/^['"]|['"]$/g, '')
        if (value === 'false') value = false
        else if (value === 'true') value = true
        current[child[1]] = value
      }
    }
    return result
  }
}

// 同步关联的内部运行时依赖（例如 MathJax 核心包版本对齐 plugins.yml 的 mathjax）。
const RELATED_DEPENDENCIES = {
  '@mathjax/src': 'mathjax',
  '@mathjax/mathjax-mhchem-font-extension': 'mathjax'
}

function checkOrSync ({ write = false } = {}) {
  const pluginsPath = path.join(root, 'plugins.yml')
  const pkgPath = path.join(root, 'package.json')
  const plugins = loadPluginsYaml(fs.readFileSync(pluginsPath, 'utf8'))
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))

  const pluginVersions = new Map()
  const mismatches = []

  for (const [key, entry] of Object.entries(plugins)) {
    if (!entry?.name || !entry?.version) {
      mismatches.push(`plugins.yml.${key}: 缺少 name 或 version`)
      continue
    }
    if (entry.name === 'butterfly-extsrc') {
      mismatches.push(`plugins.yml.${key}: 不应继续引用 butterfly-extsrc`)
    }
    const version = String(entry.version)
    const prev = pluginVersions.get(entry.name)
    if (prev && prev !== version) {
      mismatches.push(`plugins.yml.${entry.name}: 同包存在多个版本 ${prev} vs ${version}`)
    }
    pluginVersions.set(entry.name, version)
  }

  for (const [name, expected] of pluginVersions.entries()) {
    if (pkg.devDependencies && name in pkg.devDependencies && pkg.devDependencies[name] !== expected) {
      if (write) pkg.devDependencies[name] = expected
      else mismatches.push(`devDependencies.${name}: ${pkg.devDependencies[name]} !== plugins.yml(${expected})`)
    }
    if (pkg.dependencies && name in pkg.dependencies) {
      const target = `^${expected}`
      if (pkg.dependencies[name] !== target) {
        if (write) pkg.dependencies[name] = target
        else mismatches.push(`dependencies.${name}: ${pkg.dependencies[name]} !== ${target}`)
      }
    }
  }

  for (const [depName, pluginPkg] of Object.entries(RELATED_DEPENDENCIES)) {
    const expected = pluginVersions.get(pluginPkg)
    if (!expected || !pkg.dependencies || !(depName in pkg.dependencies)) continue
    const target = `^${expected}`
    if (pkg.dependencies[depName] !== target) {
      if (write) pkg.dependencies[depName] = target
      else mismatches.push(`dependencies.${depName}: ${pkg.dependencies[depName]} !== ${target}`)
    }
  }

  if (write && !mismatches.length) {
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
  }

  return { mismatches, pluginVersions }
}

if (require.main === module) {
  const checkOnly = process.argv.includes('--check')
  const { mismatches } = checkOrSync({ write: !checkOnly })
  if (mismatches.length) {
    console.error('依赖版本不同步或配置无效：\n' + mismatches.map(m => '- ' + m).join('\n'))
    process.exitCode = 1
  } else if (checkOnly) {
    console.log('plugins.yml 与 package.json 版本完全一致。')
  } else {
    console.log('已根据 plugins.yml 同步更新 package.json。')
  }
}

module.exports = { loadPluginsYaml, checkOrSync }
