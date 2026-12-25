import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createBotifiyServer, type ServerOptions } from '../src/server.js'

export type RecordedRequest = { method: string; url: string; headers: Record<string, string>; body: unknown }

export type FakeRoute = (request: RecordedRequest) => { status?: number; body?: unknown; headers?: Record<string, string>; bytes?: Uint8Array } | undefined

export const CUSTOMER_PROFILE = {
  apiKey: { id: 'key_1', name: 'test', role: 'customer_admin', scopes: ['messages:send', 'instances:read'] },
  permissions: { canManageCustomers: false },
  tenant: { id: 'tenant_1', name: 'Acme' },
}

/** A fetch that answers like Botifiy API and records every request. /auth/me answers with a customer key unless a route says otherwise. */
export function fakeFetch(routes: FakeRoute[] = []) {
  const requests: RecordedRequest[] = []
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]))
    const request: RecordedRequest = {
      method: init?.method ?? 'GET',
      url,
      headers,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }
    requests.push(request)
    for (const route of routes) {
      const answer = route(request)
      if (answer) {
        if (answer.bytes) return new Response(answer.bytes, { status: answer.status ?? 200, headers: { 'content-type': 'image/png', ...answer.headers } })
        return new Response(JSON.stringify(answer.body ?? {}), {
          status: answer.status ?? 200,
          headers: { 'content-type': 'application/json', ...answer.headers },
        })
      }
    }
    if (url.endsWith('/auth/me')) return new Response(JSON.stringify(CUSTOMER_PROFILE), { headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { impl, requests }
}

export async function connect(options: Partial<ServerOptions> & { fetch: typeof fetch }) {
  const server = createBotifiyServer({ apiKey: 'btf_test_key_123456', transport: 'stdio', ...options })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  return { client, server }
}

export function textOf(result: unknown): string {
  const content = (result as { content: Array<{ type: string; text?: string }> }).content
  return content.filter((item) => item.type === 'text').map((item) => item.text).join('\n')
}

export function jsonOf(result: unknown): any {
  const text = textOf(result)
  return JSON.parse(text.slice(text.indexOf('{')))
}
