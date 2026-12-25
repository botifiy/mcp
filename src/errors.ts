import { contract } from './generated/contract.js'
import { BotifiyApiError } from './client.js'
import { SendLimitError } from './guard.js'

export type ErrorExplanation = {
  errorCode: string
  statuses: readonly number[]
  retryable?: boolean
  action?: string
  error?: string
}

const byCode = new Map<string, ErrorExplanation>(contract.errors.map((entry) => [entry.errorCode, entry]))

export function explainErrorCode(errorCode: string): ErrorExplanation | undefined {
  return byCode.get(errorCode.trim().toUpperCase())
}

export function knownErrorCodes(): string[] {
  return [...byCode.keys()]
}

/** What an AI client should do next, for errors that have no errorCode. */
function statusHint(status: number): string | undefined {
  if (status === 0) return 'Botifiy API could not be reached. Try again in a moment.'
  if (status === 401) return 'The API key is missing or wrong. Ask the user to check BOTIFIY_API_KEY.'
  if (status === 403) return 'The key lacks the scope this tool needs, or the subscription has ended. Tell the user; do not retry.'
  if (status === 404) return 'Not found. Check the instanceId, messageId or groupJid (use list_instances or list_groups).'
  if (status === 409) return 'Conflict with the current state. Read it again (get_instance) before retrying.'
  if (status === 429) return 'Rate limited. Wait retryAfterSeconds before retrying; do not retry in a loop.'
  if (status >= 500) return 'Server error. Retrying later may work.'
  return undefined
}

/** The JSON an MCP tool returns when a call fails: enough for the AI to decide whether to retry or ask the user. */
export function describeFailure(error: unknown): Record<string, unknown> {
  if (error instanceof SendLimitError) {
    return { error: error.message, errorCode: 'MCP_SEND_LIMIT', retryable: true, retryAfterSeconds: error.retryAfterSeconds }
  }
  if (error instanceof BotifiyApiError) {
    const body = error.body ?? {}
    const known = typeof body.errorCode === 'string' ? explainErrorCode(body.errorCode) : undefined
    const action = body.action ?? known?.action
    return {
      status: error.status || undefined,
      ...body,
      error: body.error ?? error.message,
      action,
      retryable: body.retryable ?? known?.retryable,
      hint:
        action === 'retry_later_with_new_idempotency_key'
          ? 'This attempt is finished. To try again later, call the tool again with a new idempotencyKey (any new value); the same content without one returns this result.'
          : statusHint(error.status),
    }
  }
  return { error: error instanceof Error ? error.message : String(error) }
}
