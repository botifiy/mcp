import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { VERSION } from '../src/version.js'

const root = join(import.meta.dirname, '..')

test('src/version.ts matches package.json', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(VERSION, pkg.version)
})

test('the server only talks to Botifiy API over HTTP: no database, queue or Redis code', () => {
  for (const file of readdirSync(join(root, 'src'), { recursive: true }) as string[]) {
    if (!file.endsWith('.ts')) continue
    const source = readFileSync(join(root, 'src', file), 'utf8')
    assert.ok(!/from ['"](pg|redis|ioredis|bullmq|mysql2?|mongodb)['"]/.test(source), `${file} imports a database or queue client`)
    assert.ok(!/botifiy-api\/|packages\/database|packages\/queue/.test(source), `${file} imports Botifiy API internals`)
  }
})

test('stdout is reserved for the protocol: no console.log in src', () => {
  for (const file of readdirSync(join(root, 'src'), { recursive: true }) as string[]) {
    if (!file.endsWith('.ts')) continue
    assert.ok(!/console\.log\(/.test(readFileSync(join(root, 'src', file), 'utf8')), `${file} writes to stdout with console.log`)
  }
})
