#!/usr/bin/env node
// release.mjs — bump the version, update CHANGELOG, commit, tag, and push.
// Pushing the tag triggers CI, which builds the AppImage and publishes the release.
//
// Usage: node scripts/release.mjs [patch|minor|major] [--no-push]

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { execSync } from 'child_process'

const args = process.argv.slice(2)
const bump = args.find((a) => ['major', 'minor', 'patch'].includes(a)) || 'patch'
const noPush = args.includes('--no-push')

function nextVersion(current, type) {
  const parts = String(current)
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10))
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null
  if (type === 'major') return `${parts[0] + 1}.0.0`
  if (type === 'minor') return `${parts[0]}.${parts[1] + 1}.0`
  return `${parts[0]}.${parts[1]}.${parts[2] + 1}`
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const current = pkg.version
const next = nextVersion(current, bump)
if (!next) {
  console.error(`Cannot bump invalid version "${current}"`)
  process.exit(1)
}

// 1. package.json
pkg.version = next
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n')

// 2. package-lock.json
try {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
  lock.version = next
  if (lock.packages && lock.packages['']) lock.packages[''].version = next
  writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n')
} catch {
  console.warn('package-lock.json not updated (missing or unparsable).')
}

// 3. CHANGELOG — move [Unreleased] into a dated release section.
const cl = readFileSync('CHANGELOG.md', 'utf8')
const marker = '## [Unreleased]'
const idx = cl.indexOf(marker)
if (idx === -1) {
  console.error('CHANGELOG.md is missing a "## [Unreleased]" section.')
  process.exit(1)
}
const rest = cl.slice(idx + marker.length)
const nextHead = rest.match(/\n## \[/)
const content = nextHead ? rest.slice(0, nextHead.index).trim() : rest.trim()
const tailStart = nextHead ? idx + marker.length + nextHead.index : cl.length
const today = new Date().toISOString().slice(0, 10)

// Release notes belong under [Unreleased]; the script turns them into the
// version section. Refuse to run if that section was written by hand already,
// otherwise the changelog ends up with two identical headings.
const escaped = next.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
if (new RegExp(`^## \\[${escaped}\\]`, 'm').test(cl)) {
  console.error(
    `CHANGELOG.md already has a "## [${next}]" section. Put new notes under "## [Unreleased]".`
  )
  process.exit(1)
}

const newBlock = content
  ? `${marker}\n\n## [${next}] - ${today}\n\n${content}\n`
  : `${marker}\n\n## [${next}] - ${today}\n`
writeFileSync('CHANGELOG.md', cl.slice(0, idx) + newBlock + cl.slice(tailStart))

// Keep the changelog formatted so the CI formatting check stays green.
try {
  execSync('npx --no-install prettier --write CHANGELOG.md', { stdio: 'ignore' })
} catch {
  /* prettier is optional here */
}

// 4. commit + tag (stage package-lock.json only if it exists)
const files = ['package.json', 'CHANGELOG.md']
if (existsSync('package-lock.json')) files.push('package-lock.json')
execSync(`git add ${files.join(' ')}`, { stdio: 'inherit' })
execSync(`git commit -m "chore(release): v${next}"`, { stdio: 'inherit' })
execSync(`git tag v${next}`, { stdio: 'inherit' })
console.log(`\nBumped ${current} -> ${next}, committed, and tagged v${next}.`)

if (!noPush) {
  try {
    execSync('git remote get-url origin', { stdio: 'ignore' })
    execSync('git push origin HEAD', { stdio: 'inherit' })
    execSync(`git push origin v${next}`, { stdio: 'inherit' })
    console.log('Pushed branch and tag — CI will build and publish the release.')
  } catch {
    console.log('Push skipped (no origin remote). Push manually when ready.')
  }
}
