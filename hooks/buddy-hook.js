#!/usr/bin/env node
// Hook do Claude Code para o Claude Buddy: lê o evento em JSON da entrada padrão e o repassa ao
// widget em http://127.0.0.1:4747/event. Sempre sai com código 0 e nunca escreve nada na saída:
// falhar aqui não pode atrapalhar o Claude Code (e a saída de alguns hooks vira contexto do modelo).
// O comando instalado em cada conta passa a pasta dela como argumento: o widget segue uma conta de cada vez.
'use strict'

const http = require('node:http')

const PORT = Number(process.env.BUDDY_PORT) || 4747
const TIMEOUT_MS = 500
/** Pasta da conta (`~/.claude`, `~/.claude-my`…) que instalou este hook. Hook antigo, sem argumento: o widget assume `~/.claude`. */
const CONFIG_DIR = process.argv[2] || undefined

const quit = () => process.exit(0)
// Rede de segurança: nada de ficar pendurado, aconteça o que acontecer.
setTimeout(quit, TIMEOUT_MS * 2).unref()
process.on('uncaughtException', quit)

let input = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  input += chunk
})
process.stdin.on('error', quit)
process.stdin.on('end', () => {
  let event
  try {
    event = JSON.parse(input)
  } catch {
    return quit()
  }
  // Só o necessário: o tool_input pode trazer o conteúdo inteiro de arquivos. Do Notification, só o tipo (é uma lista
  // fixa de nomes); o texto do aviso fica de fora.
  const body = JSON.stringify({
    hook_event_name: event.hook_event_name,
    session_id: event.session_id,
    tool_name: event.tool_name,
    notification_type: event.notification_type,
    config_dir: CONFIG_DIR
  })
  const req = http.request(
    {
      host: '127.0.0.1',
      port: PORT,
      path: '/event',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: TIMEOUT_MS
    },
    (res) => {
      res.resume()
      res.on('end', quit)
    }
  )
  req.on('timeout', () => req.destroy())
  req.on('error', quit)
  req.end(body)
})
