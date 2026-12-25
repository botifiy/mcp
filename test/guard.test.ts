import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SendGuard, SendLimitError, recipientKey } from '../src/guard.js'

test('the same number in any format is one recipient', () => {
  assert.equal(recipientKey('201000000000'), '201000000000')
  assert.equal(recipientKey('+20 100 000 0000'), '201000000000')
  assert.equal(recipientKey('201000000000@s.whatsapp.net'), '201000000000')
  assert.equal(recipientKey('120363@g.us'), '120363@g.us')
})

test('allows 10 messages a minute, then waits for the window', () => {
  let now = 0
  const guard = new SendGuard(undefined, () => now)
  for (let i = 0; i < 10; i++) guard.claim('201000000000')
  assert.throws(() => guard.claim('201000000000'), (error: unknown) => error instanceof SendLimitError && error.retryAfterSeconds === 60)
  now = 60_000
  assert.doesNotThrow(() => guard.claim('201000000000'))
})

test('allows 20 new recipients an hour; known recipients stay allowed', () => {
  let now = 0
  const guard = new SendGuard({ messagesPerMinute: 1000, newRecipientsPerHour: 20 }, () => now)
  for (let i = 0; i < 20; i++) guard.claim(`2010000000${String(i).padStart(2, '0')}`)
  assert.throws(() => guard.claim('201999999999'), SendLimitError)
  assert.doesNotThrow(() => guard.claim('201000000005'), 'a recipient already messaged is not new')
  now = 3_600_000
  assert.doesNotThrow(() => guard.claim('201999999999'))
})
