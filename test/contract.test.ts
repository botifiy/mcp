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

test('v1 has no destructive or bulk tools (plan Q15)', () => {
  const names = tools.map((t) => t.name)
  for (const banned of ['delete_instance', 'logout_instance', 'disconnect_instance', 'delete_message', 'leave_group', 'remove_group_participants', 'delete_webhook', 'check_whatsapp_numbers', 'replay_webhook_event', 'create_group', 'add_group_participants']) {
    assert.ok(!names.includes(banned), `${banned} must not be in v1`)
  }
  const called = new Set<string>(tools.flatMap((t) => t.operationIds))
  for (const banned of ['deleteInstance', 'logoutInstance', 'disconnectInstance', 'deleteMessage', 'leaveGroup', 'removeGroupParticipants', 'deleteWebhook', 'checkWhatsAppNumbers', 'createGroup', 'addGroupParticipants']) {
    assert.ok(!called.has(banned), `no tool may call ${banned}`)
  }
  for (const tool of tools) assert.notEqual(tool.annotations.destructiveHint, true, `${tool.name} is marked destructive`)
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
