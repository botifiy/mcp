import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { normalizeBaseUrl } from './client.js'
import { SendGuard } from './guard.js'
import { createBotifiyServer } from './server.js'
import { VERSION } from './version.js'

/**
 * Remote MCP server (Streamable HTTP, stateless). Each request carries the user's own Botifiy API key
 * ("Authorization: Bearer <key>" or "x-api-key"); the key is passed to Botifiy API and never stored or logged.
 * Every tool call goes through the public API, so the API's own checks (scopes, tenant isolation, recipient checks,
 * rate limits) apply exactly as they do for any API client.
 */
export type HttpServerOptions = {
  port: number
  host?: string
  /** Botifiy API base URL. On the production server this is the API on the private network. */
  apiBaseUrl?: string
  allowInsecureBaseUrl?: boolean
  path?: string
  maxBodyBytes?: number
  /** MCP requests per minute for one key (separate from the message limits of SendGuard). */
  requestsPerMinute?: number
  log?: (line: string) => void
}

type KeyState = { guard: SendGuard; window: number[]; lastSeen: number }

function readKey(req: IncomingMessage): string | undefined {
  const auth = req.headers.authorization
  if (typeof auth === 'string' && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim() || undefined
  const header = req.headers['x-api-key']
  return typeof header === 'string' && header.trim() ? header.trim() : undefined
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

function rpcError(res: ServerResponse, status: number, message: string, headers: Record<string, string> = {}) {
  sendJson(res, status, { jsonrpc: '2.0', error: { code: -32000, message }, id: null }, headers)
}

async function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > limit) throw Object.assign(new Error('Request body too large'), { status: 413 })
    chunks.push(chunk as Buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  try {
    return text ? JSON.parse(text) : undefined
  } catch {
    throw Object.assign(new Error('Request body is not valid JSON'), { status: 400 })
  }
}

export function startHttpServer(options: HttpServerOptions): Promise<Server> {
  const path = options.path ?? '/mcp'
  const maxBody = options.maxBodyBytes ?? 1_000_000
  const perMinute = options.requestsPerMinute ?? 120
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`))
  const apiBaseUrl = normalizeBaseUrl(options.apiBaseUrl, options.allowInsecureBaseUrl)
  const keys = new Map<string, KeyState>()

  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [hash, state] of keys) if (now - state.lastSeen > 2 * 3_600_000) keys.delete(hash)
  }, 10 * 60_000)
  sweep.unref()

  const server = createServer(async (req, res) => {
    const started = Date.now()
    const url = new URL(req.url ?? '/', 'http://localhost')
    let keyId = '-'
    res.on('finish', () => {
      log(`${new Date().toISOString()} ${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms key=${keyId}`)
    })

    if (url.pathname === '/healthz') return sendJson(res, 200, { ok: true, version: VERSION })
    if (url.pathname !== path) return sendJson(res, 404, { error: 'Not found' })
    if (req.method !== 'POST') {
      return rpcError(res, 405, 'This server is stateless: send JSON-RPC requests with POST.', { allow: 'POST' })
    }

    const apiKey = readKey(req)
    if (!apiKey) {
      return rpcError(res, 401, 'Missing Botifiy API key. Send "Authorization: Bearer <your API key>" or "x-api-key: <your API key>".')
    }
    const hash = createHash('sha256').update(apiKey).digest('hex')
    keyId = hash.slice(0, 8)
    const now = Date.now()
    const state = keys.get(hash) ?? { guard: new SendGuard(), window: [], lastSeen: now }
    state.lastSeen = now
    while (state.window.length && now - state.window[0]! >= 60_000) state.window.shift()
    if (state.window.length >= perMinute) {
      const wait = Math.ceil((60_000 - (now - state.window[0]!)) / 1000)
      return rpcError(res, 429, `Too many requests for this key. Try again in ${wait} seconds.`, { 'retry-after': String(wait) })
    }
    state.window.push(now)
    keys.set(hash, state)

    let body: unknown
    try {
      body = await readBody(req, maxBody)
    } catch (error) {
      const status = (error as { status?: number }).status ?? 400
      return rpcError(res, status, (error as Error).message)
    }

    // Pass the caller's address on, so Botifiy API's per-IP limits count each caller, not this server.
    const incoming = req.headers['x-forwarded-for']
    const chain = [typeof incoming === 'string' ? incoming : undefined, req.socket.remoteAddress?.replace(/^::ffff:/, '')]
      .filter(Boolean)
      .join(', ')
    const mcp = createBotifiyServer({
      apiKey,
      baseUrl: apiBaseUrl,
      allowInsecureBaseUrl: options.allowInsecureBaseUrl,
      transport: 'http',
      guard: state.guard,
      extraHeaders: chain ? { 'x-forwarded-for': chain } : undefined,
    })
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => {
      void transport.close()
      void mcp.close()
    })
    try {
      await mcp.connect(transport)
      await transport.handleRequest(req, res, body)
    } catch (error) {
      log(`request failed: ${(error as Error).message}`)
      if (!res.headersSent) rpcError(res, 500, 'Internal server error')
    }
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port, options.host ?? '0.0.0.0', () => {
      log(`botifiy-mcp ${VERSION} listening on http://${options.host ?? '0.0.0.0'}:${options.port}${path} (API ${apiBaseUrl})`)
      resolve(server)
    })
  })
}
