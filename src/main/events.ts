import { createServer, type IncomingMessage, type Server } from 'node:http'
import { parseHookEvent } from '../shared/sessions'
import type { HookEvent } from '../shared/types'

export const EVENT_PORT = 4747
const HOST = '127.0.0.1'
const MAX_BODY = 4096

/**
 * Responde a um pedido em `/event`. Separado do servidor para dar para testar sem abrir porta.
 * Defesas para um servidor local: só aceita Host 127.0.0.1/localhost (contra DNS rebinding),
 * recusa pedidos com Origin (páginas da web) e exige JSON (o navegador precisaria de preflight).
 */
export function checkRequest(req: Pick<IncomingMessage, 'method' | 'url' | 'headers'>, port: number): number {
  if (req.url !== '/event') return 404
  if (req.method !== 'POST') return 405
  const host = req.headers.host
  if (host !== `${HOST}:${port}` && host !== `localhost:${port}`) return 403
  if (req.headers.origin !== undefined) return 403
  if (!req.headers['content-type']?.startsWith('application/json')) return 415
  return 0
}

/** Sobe o servidor dos hooks. Porta ocupada não derruba o app: só fica sem eventos. */
export function startEventServer(onEvent: (e: HookEvent) => void, port = EVENT_PORT): Server {
  const server = createServer((req, res) => {
    const reject = (code: number): void => {
      res.writeHead(code).end()
      req.resume()
    }
    const code = checkRequest(req, port)
    if (code) return reject(code)

    let body = ''
    let size = 0
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      size += Buffer.byteLength(chunk)
      if (size <= MAX_BODY) body += chunk
      else if (!res.headersSent) {
        res.writeHead(413, { Connection: 'close' }).end()
        req.destroy()
      }
    })
    req.on('end', () => {
      if (res.headersSent) return
      let event: HookEvent | null = null
      try {
        event = parseHookEvent(JSON.parse(body))
      } catch {
        // corpo inválido: cai no 400 abaixo
      }
      if (!event) return void res.writeHead(400).end()
      res.writeHead(204).end()
      onEvent(event)
    })
  })
  server.on('error', (err) => console.warn(`[buddy] servidor de eventos desligado: ${(err as Error).message}`))
  server.listen(port, HOST)
  return server
}
