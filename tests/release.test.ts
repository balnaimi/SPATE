import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  name: string
  productName: string
  version: string
  author: string
}
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as {
  version: string
  packages?: Record<string, { version?: string }>
}
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8')

describe('release metadata', () => {
  it('uses a semantic version in package.json and the lockfile', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(lock.version).toBe(pkg.version)
    expect(lock.packages?.['']?.version).toBe(pkg.version)
  })

  it('has a dated changelog section for the current version', () => {
    const heading = new RegExp(
      `^## \\[${pkg.version.replace(/\./g, '\\.')}\\] - \\d{4}-\\d{2}-\\d{2}$`,
      'm'
    )
    expect(changelog).toMatch(heading)
  })

  it('identifies the product and public contact email', () => {
    expect(pkg.name).toBe('spate')
    expect(pkg.productName).toBe('SPATE')
    expect(pkg.author).toContain('bghub@balnaimi.com')
  })
})

describe('changelog section extractor', () => {
  it('prints the section for the current version', () => {
    const output = execFileSync(
      process.execPath,
      [join(root, 'scripts/changelog-section.mjs'), pkg.version],
      { cwd: root, encoding: 'utf8' }
    )
    expect(output).toMatch(/^### /m)
    expect(output).toMatch(/^- /m)
    expect(output).not.toContain(`## [${pkg.version}]`)
  })

  it('fails loudly for a version that has no section', () => {
    expect(() =>
      execFileSync(process.execPath, [join(root, 'scripts/changelog-section.mjs'), '9.9.9'], {
        cwd: root,
        stdio: 'pipe'
      })
    ).toThrow()
  })
})
