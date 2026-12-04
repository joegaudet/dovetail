import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { install } from '../src/index.ts'

const SKILLS = ['dovetail', 'dovetail-coedit', 'dovetail-server', 'dovetail-testing']

const repo = () => mkdtempSync(join(tmpdir(), 'dovetail-skills-'))
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  )

describe('install', () => {
  it('writes the skills into .claude/skills, and reports what it wrote', () => {
    const dir = repo()
    const written = install(dir).map(f => relative(dir, f))
    expect(written.sort()).toEqual(SKILLS.map(name => `.claude/skills/${name}/SKILL.md`).sort())
    for (const file of written) expect(existsSync(join(dir, file)), file).toBe(true)
  })

  it('writes nothing with dryRun', () => {
    const dir = repo()
    expect(install(dir, { dryRun: true })).toHaveLength(SKILLS.length)
    expect(existsSync(join(dir, '.claude'))).toBe(false)
  })

  it('replaces an older copy, and keeps the other skills of the repo', () => {
    const dir = repo()
    mkdirSync(join(dir, '.claude/skills/dovetail'), { recursive: true })
    mkdirSync(join(dir, '.claude/skills/other'), { recursive: true })
    writeFileSync(join(dir, '.claude/skills/dovetail/SKILL.md'), 'old')
    writeFileSync(join(dir, '.claude/skills/other/SKILL.md'), 'mine')
    install(dir)
    expect(readFileSync(join(dir, '.claude/skills/dovetail/SKILL.md'), 'utf8')).not.toBe('old')
    expect(readFileSync(join(dir, '.claude/skills/other/SKILL.md'), 'utf8')).toBe('mine')
  })

  it('finds its assets from the build too', () => {
    // `dist/cli.js` and `dist/index.js` sit beside `src`, so `../assets` is the same folder.
    expect(files(join(import.meta.dirname, '../assets')).length).toBe(SKILLS.length)
  })
})
