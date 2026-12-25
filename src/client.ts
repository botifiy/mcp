import { randomUUID } from 'node:crypto'
import { contract } from './generated/contract.js'
import { VERSION } from './version.js'

export type OperationId = keyof typeof contract.operations

export const DEFAULT_API_BASE_URL = 'https://panel.botifiy.com/api'

/** Body of a Botifiy API error. Send failures carry errorCode, retryable and action. */
export type ApiErrorBody = {
  error?: string
  errorCode?: string
  retryable?: boolean
  action?: string
  retryAfterSeconds?: number
  [key: string]: unknown
}

export class BotifiyApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody | null,
    readonly operationId: string,
  ) {
    super(body?.error || `Botifiy API returned HTTP ${status}`)
    this.name = 'BotifiyApiError'
  }
}

export type ApiResponse = {
  status: number
  contentType: string
  body: unknown
  /** Set for binary responses (the QR code PNG). */
  bytes?: Uint8Array
}

export type CallOptions = {
  path?: Record<string, string>
  query?: Record<string, string | number | boolean | undefined>
  body?: Record<string, unknown>
  idempotencyKey?: string
  timeoutMs?: number
}

export type ClientOptions = {
  apiKey: string
  baseUrl?: string
  transport: 'stdio' | 'http'
  /** Allow an http:// base URL that is not localhost (the remote server calls the API on a private network). */
  allowInsecureBaseUrl?: boolean
  fetch?: typeof fetch
  /** Send requests wait up to 20 seconds for WhatsApp, so the default leaves room for that. */
  timeoutMs?: number
  /** Extra headers on every request, for example X-Forwarded-For from the remote server. */
  extraHeaders?: Record<string, string>
}

export function normalizeBaseUrl(raw: string | undefined, allowInsecure = false): string {
  const value = (raw || DEFAULT_API_BASE_URL).trim().replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`BOTIFIY_API_BASE_URL is not a valid URL: ${value}`)
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (local || allowInsecure))) {
    throw new Error('BOTIFIY_API_BASE_URL must use https:// (http:// is allowed for localhost only).')
  }
  return value
}

export class BotifiyClient {
  readonly baseUrl: string
  private readonly apiKey: string
  private readonly userAgent: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number
  private readonly extraHeaders: Record<string, string>

  constructor(options: ClientOptions) {
    this.apiKey = options.apiKey.trim()
    this.baseUrl = normalizeBaseUrl(options.baseUrl, options.allowInsecureBaseUrl)
    this.userAgent = `botifiy-mcp/${VERSION} (${options.transport})`
    this.fetchImpl = options.fetch ?? fetch
    this.timeoutMs = options.timeoutMs ?? 40_000
    this.extraHeaders = options.extraHeaders ?? {}
  }

  async call(operationId: OperationId, options: CallOptions = {}): Promise<ApiResponse> {
    const operation = contract.operations[operationId]
    const path = operation.path.replace(/\{([A-Za-z0-9_]+)\}/g, (_, name: string) => {
      const value = options.path?.[name]
      if (!value) throw new Error(`Missing path parameter "${name}" for ${operationId}`)
      return encodeURIComponent(value)
    })
    const url = new URL(this.baseUrl + path)
    for (const [name, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined && value !== '') url.searchParams.set(name, String(value))
    }

    const headers: Record<string, string> = {
      ...this.extraHeaders,
      accept: 'application/json, image/png',
      'user-agent': this.userAgent,
      'x-api-key': this.apiKey,
      'x-request-id': randomUUID(),
    }
    if (options.body) headers['content-type'] = 'application/json'
    if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? this.timeoutMs)
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: operation.method,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      })
    } catch (error) {
      const reason = controller.signal.aborted ? 'the request timed out' : error instanceof Error ? error.message : String(error)
      throw new BotifiyApiError(0, { error: `Could not reach Botifiy API: ${reason}`, retryable: true }, operationId)
    } finally {
      clearTimeout(timer)
    }

    const contentType = response.headers.get('content-type') ?? ''
    let body: unknown = null
    let bytes: Uint8Array | undefined
    if (contentType.startsWith('image/')) {
      bytes = new Uint8Array(await response.arrayBuffer())
    } else {
      const text = await response.text()
      try {
        body = text ? JSON.parse(text) : null
      } catch {
        body = text
      }
    }

    if (!response.ok) {
      const errorBody = body && typeof body === 'object' ? (body as ApiErrorBody) : { error: typeof body === 'string' ? body : undefined }
      const retryAfter = Number(response.headers.get('retry-after'))
      if (Number.isFinite(retryAfter) && retryAfter > 0 && errorBody.retryAfterSeconds === undefined) {
        errorBody.retryAfterSeconds = retryAfter
      }
      throw new BotifiyApiError(response.status, errorBody, operationId)
    }
    return { status: response.status, contentType, body, bytes }
  }
}
