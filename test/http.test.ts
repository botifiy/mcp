import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { startHttpServer } from '../src/http.js'
import { CUSTOMER_PROFILE } from './helpers.js'

let api: Server
let mcp: Server
let mcpUrl: string
const seenKeys: string[] = []
const seenForwardedFor: string[] = []
const logs: string[] = []

before(async () => {
  // A stand-in for Botifiy API on localhost.
  api = createServer((req, res) => {
    seenKeys.push(String(req.headers['x-api-key']))
    seenForwardedFor.push(String(req.headers['x-forwarded-for']))
    res.setHeader('content-type', 'application/json')
    if (req.url === '/api/auth/me') return res.end(JSON.stringify(CUSTOMER_PROFILE))
    if (req.url === '/api/instances') return res.end(JSON.stringify({ instances: [{ id: 'i1', state: 'connected' }] }))
    res.statusCode = 404
    res.end(JSON.stringify({ error: 'not found' }))
  })
  await new Promise<void>((done) => api.listen(0, '127.0.0.1', done))
  const apiPort = (api.address() as AddressInfo).port
  mcp = await startHttpServer({ port: 0, host: '127.0.0.1', apiBaseUrl: `http://127.0.0.1:${apiPort}/api`, log: (line) => logs.push(line) })
  mcpUrl = `http://127.0.0.1:${(mcp.address() as AddressInfo).port}/mcp`
})

after(async () => {
  await new Promise((done) => mcp.close(done))
  await new Promise((done) => api.close(done))
})

async function client(headers: Record<string, string>) {
  const c = new Client({ name: 'http-test', version: '1.0.0' })
  await c.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers } }))
  return c
}

test('answers health checks', async () => {
  const res = await fetch(mcpUrl.replace('/mcp', '/healthz'))
  assert.equal(res.status, 200)
  assert.equal(((await res.json()) as { ok: boolean }).ok, true)
})

test('refuses requests without a key', async () => {
  const res = await fetch(mcpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  })
  assert.equal(res.status, 401)
})

test('passes a Bearer key through to Botifiy API and never logs it', async () => {
  const c = await client({ authorization: 'Bearer btf_remote_key_abcdef' })
  const result = (await c.callTool({ name: 'list_instances', arguments: {} })) as { content: Array<{ text: string }> }
  assert.match(result.content[0]!.text, /"connected"/)
  assert.ok(seenKeys.includes('btf_remote_key_abcdef'))
  assert.ok(logs.length > 0)
  assert.ok(logs.every((line) => !line.includes('btf_remote_key_abcdef')), 'a log line contains the key')
  await c.close()
})

test('accepts the x-api-key header too', async () => {
  const c = await client({ 'x-api-key': 'btf_other_key_123456' })
  const tools = await c.listTools()
  assert.ok(tools.tools.some((t) => t.name === 'send_text_message'))
  await c.close()
})

test("forwards the caller's address to Botifiy API in X-Forwarded-For", async () => {
  const c = await client({ authorization: 'Bearer btf_forward_key_123456', 'x-forwarded-for': '203.0.113.7' })
  await c.callTool({ name: 'list_instances', arguments: {} })
  assert.ok(
    seenForwardedFor.some((value) => value === '203.0.113.7, 127.0.0.1'),
    `expected "203.0.113.7, 127.0.0.1", got ${JSON.stringify(seenForwardedFor.slice(-3))}`,
  )
  await c.close()
})

test('GET is not supported on a stateless server', async () => {
  const res = await fetch(mcpUrl, { headers: { authorization: 'Bearer btf_x_12345678' } })
  assert.equal(res.status, 405)
})
