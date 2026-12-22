#!/usr/bin/env node
// Prints the CHANGELOG section for one version, for use as release notes.
// Usage: node scripts/changelog-section.mjs 1.2.3 > notes.md

import { readFileSync } from 'node:fs'

const requested = (process.argv[2] || '').trim().replace(/^v/i, '')
if (!requested) {
  console.error('Usage: node scripts/changelog-section.mjs <version>')
  process.exit(1)
}

const text = readFileSync('CHANGELOG.md', 'utf8')
const escaped = requested.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const heading = new RegExp(`^## \\[${escaped}\\](?: - .*)?\\s*$`, 'm')
const match = heading.exec(text)

if (!match) {
  console.error(`CHANGELOG.md has no section for version ${requested}`)
  process.exit(1)
}

const rest = text.slice(match.index + match[0].length)
const nextHeading = /^## \[/m.exec(rest)
const body = (nextHeading ? rest.slice(0, nextHeading.index) : rest).trim()

if (!body) {
  console.error(`CHANGELOG.md section for version ${requested} is empty`)
  process.exit(1)
}

process.stdout.write(`${body}\n`)
