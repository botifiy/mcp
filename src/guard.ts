/**
 * Extra limits for messages sent through this MCP server, on top of Botifiy API's own limits (never instead of them).
 * An AI agent can loop; these limits stop it from flooding a WhatsApp number:
 *   - at most `messagesPerMinute` messages in any 60 seconds,
 *   - at most `newRecipientsPerHour` recipients that this session has not messaged before, in any hour.
 * One guard lives for one stdio process, or for one API key on the remote server.
 */
import { createHash } from 'node:crypto'

export type GuardLimits = { messagesPerMinute: number; newRecipientsPerHour: number }

export const DEFAULT_GUARD_LIMITS: GuardLimits = { messagesPerMinute: 10, newRecipientsPerHour: 20 }

/** A repeated send within this time of the first one reuses the first idempotency key, so it is sent once. */
export const DUPLICATE_WINDOW_MS = 600_000

export class SendLimitError extends Error {
  constructor(
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(message)
    this.name = 'SendLimitError'
  }
}

/** Phone numbers in any format and their JIDs count as the same recipient. */
export function recipientKey(to: string): string {
  const value = to.trim().toLowerCase()
  if (value.includes('@')) {
    const [user = '', server = ''] = value.split('@')
    return server === 's.whatsapp.net' || server === 'c.us' ? user.replace(/\D/g, '') : value
  }
  return value.replace(/\D/g, '')
}

export class SendGuard {
  private readonly sends: number[] = []
  private readonly firstSeen = new Map<string, number>()
  private readonly recent = new Map<string, { key: string; at: number }>()

  constructor(
    private readonly limits: GuardLimits = DEFAULT_GUARD_LIMITS,
    private readonly now: () => number = Date.now,
  ) {}

  /** Throws SendLimitError when this send would go over a limit; otherwise records it. */
  claim(to: string): void {
    const now = this.now()
    while (this.sends.length && now - this.sends[0]! >= 60_000) this.sends.shift()
    for (const [key, at] of this.firstSeen) if (now - at >= 3_600_000) this.firstSeen.delete(key)

    if (this.sends.length >= this.limits.messagesPerMinute) {
      const wait = Math.ceil((60_000 - (now - this.sends[0]!)) / 1000)
      throw new SendLimitError(
        `This MCP server sends at most ${this.limits.messagesPerMinute} messages a minute. Wait ${wait} seconds, or send from your own code with Botifiy API for higher volume.`,
        wait,
      )
    }

    const key = recipientKey(to)
    if (!this.firstSeen.has(key)) {
      if (this.firstSeen.size >= this.limits.newRecipientsPerHour) {
        const oldest = Math.min(...this.firstSeen.values())
        const wait = Math.ceil((3_600_000 - (now - oldest)) / 1000)
        throw new SendLimitError(
          `This MCP server messages at most ${this.limits.newRecipientsPerHour} new recipients an hour, to protect the WhatsApp number. Wait ${wait} seconds. It never sends bulk or broadcast messages.`,
          wait,
        )
      }
      this.firstSeen.set(key, now)
    }
    this.sends.push(now)
  }

  /**
   * The idempotency key for a send with this fingerprint (operation, instance and body). The same send within
   * DUPLICATE_WINDOW_MS of the first one gets the first key back, counted from that first send rather than from
   * a clock boundary, so a quick retry is never sent twice. After the window, the same content is a new message.
   */
  idempotencyKey(fingerprint: string): string {
    const now = this.now()
    for (const [entry, value] of this.recent) if (now - value.at >= DUPLICATE_WINDOW_MS) this.recent.delete(entry)
    const existing = this.recent.get(fingerprint)
    if (existing) return existing.key
    const key = `mcp-${createHash('sha256').update(`${fingerprint}:${now}`).digest('hex').slice(0, 40)}`
    this.recent.set(fingerprint, { key, at: now })
    return key
  }
}
