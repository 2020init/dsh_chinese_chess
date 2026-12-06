// Fails when docs (or the README) leak machine-local paths or credentials.
// Deliberately simple: a small deny-list beats a clever parser for this job.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const TARGETS = ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'docs']
const EXTS = new Set(['.md', '.txt', '.yml', '.yaml', '.json', '.mjs', '.js', '.html'])

const RULES = [
  { name: 'Windows drive path', re: /\b[A-Za-z]:[\\/](?:REA|Users|Program|Windows|DeepSeek)/ },
  { name: 'user home path', re: /\/(?:Users|home)\/[A-Za-z0-9._-]+\// },
  { name: 'temp dir path', re: /AppData[\\/]Local[\\/]Temp/i },
  { name: 'github token', re: /\bgh[pousr]_[A-Za-z0-9]{16,}/ },
  { name: 'generic secret', re: /\b(?:api[_-]?key|secret|passwd|password)\s*[:=]\s*['"][^'"]{8,}/i },
]

function walk(path, out) {
  const stat = statSync(path)
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path)) walk(join(path, entry), out)
    return
  }
  if (EXTS.has(path.slice(path.lastIndexOf('.')))) out.push(path)
}

const files = []
for (const target of TARGETS) {
  try {
    walk(join(ROOT, target), files)
  } catch {
    /* optional file */
  }
}

let problems = 0
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  const lines = text.split(/\r?\n/)
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (!rule.re.test(line)) continue
      problems += 1
      console.error(`${relative(ROOT, file)}:${index + 1}  ${rule.name}\n    ${line.trim().slice(0, 120)}`)
    }
  })
}

if (problems > 0) {
  console.error(`\n${problems} suspicious line(s). Remove machine-local paths and secrets before committing.`)
  process.exit(1)
}
console.log(`checked ${files.length} file(s): no machine-local paths or secrets found`)
