// Manual end-to-end check against the real Botifiy API, through the built stdio server (dist/cli.js),
// the same way Claude Code or Cursor runs it. Not part of `npm test`: it needs a real key.
//   BOTIFIY_API_KEY=... node scripts/live-check.mjs read <instanceId>
//   BOTIFIY_API_KEY=... node scripts/live-check.mjs call <tool> '<json args>'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const [mode, a, b] = process.argv.slice(2)
const client = new Client({ name: 'live-check', version: '1.0.0' })
await client.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/cli.js'], env: { ...process.env } }))

const short = (result) =>
  result.content.map((c) => (c.type === 'image' ? `[image ${c.mimeType} ${c.data.length} b64 chars]` : c.text)).join('\n').slice(0, 900)

if (mode === 'read') {
  const list = await client.listTools()
  console.log(`tools: ${list.tools.length} -> ${list.tools.map((t) => t.name).join(', ')}`)
  for (const [name, args] of [
    ['get_account', {}],
    ['list_instances', {}],
    ['get_instance', { instanceId: a }],
    ['list_webhook_event_types', {}],
    ['list_webhooks', { instanceId: a }],
    ['list_groups', { instanceId: a, limit: 3 }],
    ['explain_error', { errorCode: 'WHATSAPP_NEW_CHAT_BLOCKED' }],
    ['get_instance', { instanceId: '00000000-0000-4000-8000-000000000000' }],
  ]) {
    const result = await client.callTool({ name, arguments: args })
    console.log(`\n== ${name} ${JSON.stringify(args)} isError=${Boolean(result.isError)}\n${short(result)}`)
  }
} else if (mode === 'call') {
  const result = await client.callTool({ name: a, arguments: JSON.parse(b) })
  console.log(`== ${a} isError=${Boolean(result.isError)}\n${short(result)}`)
}
await client.close()
