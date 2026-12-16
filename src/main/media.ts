// Lê da central de mídia do Windows (a mesma do controle de volume) se o Spotify está tocando.
// Não usa login nem a API web do Spotify, e nunca lê o nome da música.
import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import { parseMediaLine } from '../shared/music'
import type { MediaStatus } from '../shared/types'

/**
 * Roda num PowerShell de vida longa: consulta a cada 1 s e só escreve quando o status muda.
 * Sai sozinho se o app sumir (PID do pai em BUDDY_PARENT). Sem aspas duplas: vai como argumento.
 */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
$type = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$task = $asTask.MakeGenericMethod($type).Invoke($null, @($type::RequestAsync()))
$task.Wait(-1) | Out-Null
$manager = $task.Result
$parent = [int]$env:BUDDY_PARENT
$last = ''
while ($true) {
  if (-not (Get-Process -Id $parent -ErrorAction SilentlyContinue)) { exit }
  $status = 'none'
  foreach ($s in $manager.GetSessions()) {
    if ($s.SourceAppUserModelId -match 'spotify') {
      $status = if ($s.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { 'playing' } else { 'paused' }
      break
    }
  }
  if ($status -ne $last) { [Console]::Out.WriteLine($status); [Console]::Out.Flush(); $last = $status }
  Start-Sleep -Milliseconds 1000
}
`

const RETRY_MS = 5_000
const MAX_RETRY_MS = 60_000

/** Liga o watcher. Se o PowerShell cair, avisa `none` e tenta de novo (5 s, 10 s… até 60 s). */
export function startMediaWatcher(onStatus: (s: MediaStatus) => void): { stop(): void } {
  let child: ChildProcess | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let failures = 0

  const retry = (): void => {
    if (stopped || timer) return
    onStatus('none')
    timer = setTimeout(() => {
      timer = undefined
      start()
    }, Math.min(MAX_RETRY_MS, RETRY_MS * 2 ** failures++))
  }

  const start = (): void => {
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, BUDDY_PARENT: String(process.pid) }
    })
    child.once('error', retry)
    child.once('exit', retry)
    createInterface({ input: child.stdout! }).on('line', (line) => {
      const status = parseMediaLine(line)
      if (!status) return
      failures = 0
      onStatus(status)
    })
  }

  start()
  return {
    stop() {
      stopped = true
      clearTimeout(timer)
      child?.kill()
    }
  }
}
