// SPDX-License-Identifier: Apache-2.0
// Dragonfly 项目文件；来源与署名见 NOTICE。
// 在现有站点生成临时组件文章并执行浏览器检查。
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

if (!process.argv[2]) throw new Error('Pass the consumer site directory')
const site = path.resolve(process.argv[2])
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dragonfly-site-test-'))
const created = []
const run = (file, args, env = process.env) => {
  const result = spawnSync(file, args, { cwd: site, env, encoding: 'utf8', timeout: 120000 })
  process.stdout.write(result.stdout || '')
  process.stderr.write(result.stderr || '')
  if (result.status !== 0 || /^ERROR\b/m.test((result.stdout || '') + (result.stderr || ''))) throw result.error || new Error(`${path.basename(file)} exited with ${result.status}`)
}

;(async () => {
  try {
    const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/components.md'), 'utf8')
    for (const encrypted of [false, true]) {
      const slug = `component-test-${encrypted ? 'private' : 'public'}-${process.pid}`
      const content = fixture.replace(/^abbrlink:.*$/m, `abbrlink: ${slug}`)
        .replace(/^title:.*$/m, `title: ${encrypted ? 'Component integration test' : 'Public Component integration test <T>'}`)
      const file = path.join(site, 'source/_posts', `${slug}.md`)
      fs.writeFileSync(file, encrypted ? content : content.replace(/^password:.*\n/m, ''), { flag: 'wx' })
      created.push(file)
    }
    for (const encrypted of [false, true]) {
      const slug = `ssr-mathjax-${encrypted ? 'private' : 'public'}-${process.pid}`
      const content = (fixture + fs.readFileSync(path.join(__dirname, 'fixtures/math-layout.md'), 'utf8')).replace(/^abbrlink:.*$/m, `abbrlink: ${slug}\nmath: mathjax`)
        .replace(/^title:.*$/m, `title: Server MathJax ${encrypted ? 'private' : 'public'}`)
      const file = path.join(site, 'source/_posts', `${slug}.md`)
      fs.writeFileSync(file, encrypted ? content : content.replace(/^password:.*\n/m, ''), { flag: 'wx' })
      created.push(file)
    }
    const output = path.join(temp, 'public')
    const config = path.join(temp, 'config.json')
    fs.writeFileSync(config, JSON.stringify({
      public_dir: output,
      theme_config: {
        navigation: { enable: true, cache: true, preload: true, exclude: ['/policy/'] },
        visitor_counter: { site_uv: true, site_pv: true, page_pv: true, element_id: { site_uv: 'custom-uv', site_pv: 'custom-site-pv', page_pv: 'custom-page-pv' }, element_class: { site_uv: 'custom-count', site_pv: 'custom-count', page_pv: 'custom-count' } },
        darkmode: { enable: true, button: true },
        seo: { structured_data: { enable: true } },
        search: { use: 'minisearch' },
        media: { lightbox: { use: 'fancybox', options: { dragToClose: false } } },
        charts: {
          echarts: { enable: true, height: 320, init_options: { renderer: 'svg' } },
          chartjs: { enable: true, options: { animation: false } },
          mermaid: { enable: true, options: { fontFamily: 'monospace' } }
        },
        math: { use: 'katex', per_page: true, mathjax: { mhchem: true, tex: { macros: { AuditSymbol: '\\mathbf{X}' } } }, katex: { copy_tex: true, mhchem: true, options: { macros: { '\\AuditSymbol': '\\mathbf{X}' } } } }
      }
    }))
    run(path.join(site, 'node_modules/.bin/hexo'), ['generate', '--config', `${path.join(site, '_config.yml')},${config}`])
    const root = require('js-yaml').load(fs.readFileSync(path.join(site, '_config.yml'), 'utf8')).root || '/'
    run(process.execPath, [path.join(__dirname, 'site-browser.cjs'), output], { ...process.env, TEST_ROOT: root })
  } finally {
    created.forEach(file => fs.unlinkSync(file))
    fs.rmSync(path.join(site, '_multiconfig.yml'), { force: true })
    if (process.env.TEST_KEEP_OUTPUT) console.log('Test output:', temp)
    else fs.rmSync(temp, { recursive: true, force: true })
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
