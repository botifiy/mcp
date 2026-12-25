#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { startHttpServer } from './http.js'
import { createBotifiyServer } from './server.js'
import { VERSION } from './version.js'

const HELP = `botifiy-mcp ${VERSION}: MCP server for Botifiy API (WhatsApp)

Usage:
  npx -y @botifiy/mcp            Run over stdio (Claude Code, Claude Desktop, Cursor, VS Code)
  npx -y @botifiy/mcp --http     Run the remote Streamable HTTP server

Environment:
  BOTIFIY_API_KEY        Your Botifiy API key (stdio). Keep it out of shared files.
  BOTIFIY_API_BASE_URL   Optional. Default https://panel.botifiy.com/api
  PORT, HOST             --http only. Default 3340 and 0.0.0.0

Docs: https://botifiy.com/whatsapp-api/docs/mcp`

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(`${HELP}\n`)
    return
  }
  if (args.includes('--version') || args.includes('-v')) {
    process.stdout.write(`${VERSION}\n`)
    return
  }

  if (args.includes('--http')) {
    await startHttpServer({
      port: Number(process.env.PORT || 3340),
      host: process.env.HOST || '0.0.0.0',
      apiBaseUrl: process.env.BOTIFIY_API_BASE_URL,
      allowInsecureBaseUrl: process.env.BOTIFIY_ALLOW_INSECURE_BASE_URL === 'true',
    })
    return
  }

  const apiKey = process.env.BOTIFIY_API_KEY
  const server = createBotifiyServer({ apiKey, baseUrl: process.env.BOTIFIY_API_BASE_URL, transport: 'stdio' })
  await server.connect(new StdioServerTransport())
  // stdout carries the MCP protocol: logs go to stderr only, and never include the key.
  process.stderr.write(`botifiy-mcp ${VERSION} running on stdio${apiKey ? '' : ' (BOTIFIY_API_KEY is not set)'}\n`)
}

main().catch((error) => {
  process.stderr.write(`botifiy-mcp: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
})
