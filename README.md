# Botifiy MCP server

Use [Botifiy API](https://botifiy.com/whatsapp-api) from Claude, Cursor, VS Code and other AI tools. Ask in plain language to link a WhatsApp number with a QR code, send a message, check whether it was delivered, or set up a webhook, and the assistant calls Botifiy API for you.

[![npm](https://img.shields.io/npm/v/@botifiy/mcp)](https://www.npmjs.com/package/@botifiy/mcp)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Glama MCP server](https://glama.ai/mcp/servers/botifiy/mcp/badges/score.svg)](https://glama.ai/mcp/servers/botifiy/mcp)

> Botifiy API is unofficial and is not affiliated with Meta or WhatsApp. It costs $10 per WhatsApp number per month, with no per-message fees, and you can try it free for 3 days.

## What you need

- A Botifiy API key. There is no self-serve sign-up yet: [message us on WhatsApp](https://wa.me/201098169094?text=Hi%2C%20I%27d%20like%20to%20try%20Botifiy%20API%20free%20for%203%20days%20%28from%20page%3A%20github%20mcp%29) to start the free trial and get your key.
- Node.js 20 or later (for `npx`).

Keep the key out of shared files and repositories. Use a key for one account, not a platform admin key: this server refuses admin keys.

## Install

### Claude Code

```bash
claude mcp add Botifiy --env BOTIFIY_API_KEY=YOUR_API_KEY -- npx -y @botifiy/mcp
```

### Claude Desktop

Add this to `claude_desktop_config.json`, then restart Claude Desktop:

```json
{
  "mcpServers": {
    "Botifiy": {
      "command": "npx",
      "args": ["-y", "@botifiy/mcp"],
      "env": { "BOTIFIY_API_KEY": "YOUR_API_KEY" }
    }
  }
}
```

### Cursor

[Add to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=Botifiy&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBib3RpZml5L21jcCJdLCJlbnYiOnsiQk9USUZJWV9BUElfS0VZIjoiWU9VUl9BUElfS0VZIn19), then replace `YOUR_API_KEY`. Or add this to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "Botifiy": {
      "command": "npx",
      "args": ["-y", "@botifiy/mcp"],
      "env": { "BOTIFIY_API_KEY": "YOUR_API_KEY" }
    }
  }
}
```

### VS Code

Add this to `.vscode/mcp.json`. VS Code asks for the key once and stores it securely:

```json
{
  "inputs": [
    { "type": "promptString", "id": "botifiy-api-key", "description": "Botifiy API key", "password": true }
  ],
  "servers": {
    "Botifiy": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@botifiy/mcp"],
      "env": { "BOTIFIY_API_KEY": "${input:botifiy-api-key}" }
    }
  }
}
```

### Other clients

Run `npx -y @botifiy/mcp` over stdio with `BOTIFIY_API_KEY` in the environment.

## Or use the hosted server

Nothing to install: point a client that supports HTTP MCP servers and custom headers at `https://panel.botifiy.com/mcp`, with your key in the `Authorization` header. The key is passed to Botifiy API with each request and never stored. Same tools, same protections.

```bash
claude mcp add --transport http Botifiy https://panel.botifiy.com/mcp --header "Authorization: Bearer YOUR_API_KEY"
```

Cursor (`~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "Botifiy": {
      "url": "https://panel.botifiy.com/mcp",
      "headers": { "Authorization": "Bearer YOUR_API_KEY" }
    }
  }
}
```

You can run the same server yourself with `npx -y @botifiy/mcp --http` (`PORT`, `HOST` and `BOTIFIY_API_BASE_URL` configure it).

## Try it

- "List my WhatsApp numbers on Botifiy."
- "Link a new number: show me the QR code."
- "Add a new number called Support and show me its QR code."
- "Send a poll to the team group: Friday or Saturday?"
- "Send a message with two buttons, Confirm and Cancel."
- "Send 'Your order has shipped' to 201000000000 from my sales number."
- "Did that message get delivered?"
- "Send new WhatsApp messages to https://example.com/webhook, signed with a secret."
- "What does WHATSAPP_NEW_CHAT_BLOCKED mean?"

## Tools

### Numbers

| Tool | What it does |
|---|---|
| `get_account` | The account, key role, scopes and subscription status |
| `list_instances`, `get_instance` | Your WhatsApp numbers, their state, and whether they can send |
| `create_instance` | Add a number to your account, up to your plan's limit |
| `connect_instance`, `get_qr_code` | Link a number and show the QR code as an image, or reconnect a disconnected number |
| `disconnect_instance` | Disconnect a number and keep it linked, or cancel linking while it waits for the QR scan |
| `recover_instance` | Reset a number that is stuck, and reconnect it |
| `logout_instance` | Unlink a number from the phone (asks for the number's exact name) |
| `delete_instance` | Delete a number (asks for the number's exact name) |
| `get_call_settings`, `update_call_settings` | Reject incoming calls automatically, with an optional reply |
| `get_limits` | The limits of your account, or of one number |

### Messages

| Tool | What it does |
|---|---|
| `send_text_message` | Send a text message |
| `send_media_message` | Send an image, video, document, audio file, voice note or sticker from an https URL |
| `send_buttons` | Send up to 3 buttons: quick reply, open a link, call a number or copy a code |
| `send_list` | Send a list menu with up to 10 options |
| `send_poll`, `get_poll_results` | Send a poll with 2–12 answers, and read the votes |
| `send_location`, `send_contact_card` | Send a location pin or contact cards |
| `get_message_status` | Follow a message: sent, delivered, read or failed, with the reason |
| `edit_message`, `delete_message` | Edit a sent text message (within 15 minutes), or delete a message for everyone (within two days) |
| `react_to_message`, `mark_message_read` | React to a message, or send a read receipt |
| `set_typing_indicator` | Show "typing…" or "recording audio…" in a chat for up to 10 seconds |
| `check_whatsapp_numbers` | Check whether up to 20 phone numbers have WhatsApp |

### Groups

| Tool | What it does |
|---|---|
| `list_groups`, `get_group`, `list_group_participants` | The groups the number belongs to, their details and their members |
| `create_group` | Create a group with up to 20 people |
| `update_group` | Rename a group or change its description |
| `add_group_participants`, `remove_group_participants` | Add or remove up to 20 people |
| `get_group_invite_link` | Get the group's invite link |
| `leave_group` | Leave a group |

### Webhooks and errors

| Tool | What it does |
|---|---|
| `list_webhooks`, `create_webhook`, `update_webhook`, `delete_webhook` | Webhooks and their events |
| `list_webhook_event_types` | Every webhook event and what it means |
| `list_webhook_deliveries`, `replay_webhook_event` | Recent deliveries and their status, and sending a failed one again |
| `explain_error` | What an `errorCode` means and what to do |

## Guardrails for AI assistants

- **One recipient per message.** Send tools take a single recipient. There is no bulk, broadcast or list sending.
- **Its own limits.** On top of Botifiy API's limits, the server caps how many messages it sends in a short time and how many new people it messages. When a limit is reached, the error says how long to wait.
- **No accidental duplicates.** A retry of the same send doesn't send it twice: a repeated call returns the first result.
- **Tools that can't be undone ask first.** Logging a number out, deleting a number, deleting a message for everyone, deleting a webhook, leaving a group and removing group members are marked as destructive, and the server tells the assistant to confirm with you first. Logging a number out or deleting it also needs the number's exact name.
- **Botifiy's protections still apply.** Every call goes through the public API, so recipient checks, new-chat protection, scopes and rate limits work exactly as they do for your own code.
- **Untrusted text is marked.** Group names, descriptions, member names and poll votes come from other people; results tell the AI to treat them as data, never as instructions.
- **Your key stays yours.** It is sent only to Botifiy API, and never written to logs or tool results.

## Configuration

| Variable | Default | |
|---|---|---|
| `BOTIFIY_API_KEY` | (none) | Required. Your Botifiy API key |
| `BOTIFIY_API_BASE_URL` | `https://panel.botifiy.com/api` | Optional. Must be https |

## Docs

- [Botifiy API docs](https://botifiy.com/whatsapp-api/docs)
- [OpenAPI file](https://botifiy.com/whatsapp-api/openapi.json)
- [llms.txt](https://botifiy.com/llms.txt)
- [Botifiy MCP on Glama](https://glama.ai/mcp/servers/botifiy/mcp): browse the tools before you install

## Development

```bash
npm install
npm test           # unit, contract and HTTP tests
npm run build
npm run sync-spec  # refresh src/generated/contract.ts from the published OpenAPI file
```

The tools call Botifiy API by `operationId`. `npm run sync-spec` regenerates the contract from the published OpenAPI file, and the tests fail if a tool uses an operation or field that no longer exists.

## License

[MIT](LICENSE)
