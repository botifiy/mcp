import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contract } from '../src/generated/contract.js'
import { tools } from '../src/tools.js'

const operations = contract.operations as Record<string, { method: string; path: string; bodyProperties: readonly string[]; requiredBody: readonly string[]; query: readonly string[] }>

test('every tool calls operations that exist in Botifiy API', () => {
  for (const tool of tools) {
    for (const id of tool.operationIds) assert.ok(operations[id], `${tool.name}: operation ${id} is not in openapi.json`)
  }
})

test('every body field and query parameter a tool sends exists in the spec', () => {
  for (const tool of tools) {
    for (const id of tool.operationIds) {
      const operation = operations[id]!
      for (const field of tool.bodyFields) {
        // A tool that maps to several operations (send_media_message) sends each one only the fields it accepts.
        if (tool.operationIds.length > 1 && !operation.bodyProperties.includes(field)) continue
        assert.ok(operation.bodyProperties.includes(field), `${tool.name}: ${id} has no body field "${field}"`)
      }
      for (const field of tool.queryFields ?? []) {
        assert.ok(operation.query.includes(field), `${tool.name}: ${id} has no query parameter "${field}"`)
      }
      for (const required of operation.requiredBody) {
        assert.ok(tool.bodyFields.includes(required), `${tool.name}: ${id} requires "${required}", which the tool never sends`)
      }
    }
  }
})

test('send tools take exactly one recipient, never a list', () => {
  for (const tool of tools.filter((t) => t.sendsMessage)) {
    assert.ok(tool.bodyFields.includes('remoteJid'), `${tool.name} must send remoteJid`)
    const to = tool.inputSchema.to as unknown as { safeParse: (value: unknown) => { success: boolean } }
    assert.equal(to.safeParse('201000000000').success, true)
    assert.equal(to.safeParse(['201000000000', '201111111111']).success, false, `${tool.name} accepted a list of recipients`)
    assert.ok(!Object.keys(tool.inputSchema).some((name) => /recipients|numbers|phones|list/i.test(name)), `${tool.name} has a bulk-looking input`)
  }
})

const DESTRUCTIVE = ['logout_instance', 'delete_instance', 'delete_message', 'delete_webhook', 'leave_group', 'remove_group_participants']

test('exactly the tools that cannot be undone are marked destructive and ask for confirmation', () => {
  const marked = tools.filter((t) => t.annotations.destructiveHint === true).map((t) => t.name).sort()
  assert.deepEqual(marked, [...DESTRUCTIVE].sort())
  for (const tool of tools.filter((t) => DESTRUCTIVE.includes(t.name))) {
    assert.equal(tool.annotations.readOnlyHint, false)
    assert.match(tool.description, /ask the user|confirm/i, `${tool.name} must tell the AI to ask the user first`)
  }
  for (const name of ['logout_instance', 'delete_instance']) {
    const tool = tools.find((t) => t.name === name)!
    assert.ok('confirmName' in tool.inputSchema, `${name} must require confirmName`)
    assert.equal(tool.operationIds[0], 'getInstance', `${name} must read the instance name before acting`)
  }
})

test('every public API operation has a tool, except the generic media endpoint', () => {
  const called = new Set<string>(tools.flatMap((t) => t.operationIds))
  // sendMediaMessage only covers image and video, which sendImageMessage and sendVideoMessage already do.
  const missing = Object.keys(operations).filter((id) => !called.has(id) && id !== 'sendMediaMessage')
  assert.deepEqual(missing, [])
})

test('tool names are unique snake_case, and read-only tools say so', () => {
  const names = tools.map((t) => t.name)
  assert.equal(new Set(names).size, names.length)
  for (const tool of tools) {
    assert.match(tool.name, /^[a-z][a-z_]*$/)
    assert.ok(tool.description.length > 40, `${tool.name} needs a description written for the AI`)
    if (tool.operationIds.every((id) => operations[id]!.method === 'GET')) {
      assert.equal(tool.annotations.readOnlyHint, true, `${tool.name} only reads, so readOnlyHint must be true`)
    }
  }
})

test('the error catalog came from the spec', () => {
  assert.ok(contract.errors.length >= 30)
  const codes = contract.errors.map((e) => e.errorCode)
  for (const code of ['WHATSAPP_NEW_CHAT_BLOCKED', 'RECIPIENT_NOT_ON_WHATSAPP', 'MESSAGE_EXPIRED', 'INSTANCE_NOT_READY']) {
    assert.ok(codes.includes(code as never), `${code} missing from the catalog`)
  }
})
