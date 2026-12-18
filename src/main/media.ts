// Lê do Windows, num processo PowerShell só:
// - música: na central de mídia (a mesma do controle de volume), se o Spotify está tocando. Sem login, sem API web do
//   Spotify, e nunca lê o nome da música;
// - reunião: no registro de privacidade do Windows (o mesmo do ícone de "microfone em uso"), se o Teams está com o
//   microfone ou a câmera abertos. Só os horários de início e fim do uso; nada da reunião, dos participantes ou do áudio;
// - tela cheia (só no modo barra de tarefas): se algum app está em tela cheia, quando a barra de tarefas some. Só esse
//   sim/não do Windows (`SHQueryUserNotificationState`); nada sobre qual app;
// - janelas abertas (só enquanto um boneco jogado está fora do lugar, e só se o main pedir): posição e tamanho de cada
//   janela visível, da frente para trás. Nunca título, programa ou classe; o PID só serve para pular as janelas do app.
import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { Rect } from '../shared/layout'
import { parseWindowsLine } from '../shared/flight'
import { parseMeetingLine } from '../shared/meeting'
import { parseMediaLine } from '../shared/music'
import { parseFullscreenLine } from '../shared/taskbar'
import type { MediaStatus, MeetingReading } from '../shared/types'

/**
 * Roda num PowerShell de vida longa. Só escreve quando algo muda.
 *
 * Música: dorme até o Windows avisar de uma mudança. Consultar a cada 1 s atrasava a reação em até 1 s e gastava ~4× mais
 * CPU. O Windows PowerShell recusa eventos do WinRT no `Register-ObjectEvent`, então o script monta o delegate com
 * `System.Linq.Expressions`, sem `Add-Type`, que chamaria o `csc.exe` a cada início. O delegate só acorda o laço. Se a
 * assinatura falhar, volta a consultar a cada 1 s. Os 15 s são só uma rede de segurança.
 *
 * Reunião: o registro não avisa quando muda, então o laço acorda a cada 1 s e lê duas chaves (barato). Nessas voltas o
 * Spotify não é consultado de novo: só quando o evento dele acorda o laço, ou a cada 15 s. `LastUsedTimeStop` = 0 quer
 * dizer "aberto agora"; se o Teams cair com o microfone aberto, o valor fica preso em 0, por isso confere o processo.
 *
 * Tela cheia: também a cada 1 s. A função do shell32 é declarada com `DefinePInvokeMethod`, de novo sem `Add-Type`.
 * Estados 2 a 4 = app em tela cheia, jogo em Direct3D ou modo apresentação.
 *
 * Se a central de mídia não abrir, avisa `none` e segue só com a reunião (um erro na música não apaga a reunião).
 *
 * Janelas: com BUDDY_WINDOWS o script lê pedidos da entrada padrão (`windows 1` liga a varredura, `windows 0` desliga) e,
 * ligada, varre a cada 200 ms o `GetTopWindow`/`GetWindow` (da frente para trás, até 2 000), com `DwmGetWindowAttribute`
 * para o retângulo sem a sombra (9) e para pular as ocultas pelo DWM (14). Escreve `windows l,t,r,b …` (pixels de tela) só
 * quando muda; `windows 1` zera o último valor, então a primeira resposta sempre sai, e `windows 0` apaga a última lista:
 * nenhuma posição fica guardada. Os outros leitores seguem no ritmo deles, e a entrada fechada só encerra a leitura de
 * pedidos (o laço não gira à toa).
 *
 * Liga só o que o app pediu (BUDDY_MUSIC, BUDDY_MEETING, BUDDY_FULLSCREEN, BUDDY_WINDOWS). Sai sozinho se o app sumir
 * (evento `Exited` do PID em BUDDY_PARENT). Sem aspas duplas: vai como argumento.
 */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$music = $env:BUDDY_MUSIC -eq '1'
$meeting = $env:BUDDY_MEETING -eq '1'
$fullscreen = $env:BUDDY_FULLSCREEN -eq '1'
$windows = $env:BUDDY_WINDOWS -eq '1'
$parent = Get-Process -Id ([int]$env:BUDDY_PARENT)
$wake = [System.Threading.AutoResetEvent]::new($false)
function Add-Wake($target, $targetType, $name) {
  $ev = $targetType.GetEvent($name)
  $X = [System.Linq.Expressions.Expression]
  $params = [System.Linq.Expressions.ParameterExpression[]]@($ev.EventHandlerType.GetMethod('Invoke').GetParameters() | ForEach-Object { $X::Parameter($_.ParameterType) })
  $body = $X::Call($X::Constant($wake), [System.Threading.EventWaitHandle].GetMethod('Set'))
  $ev.GetAddMethod().Invoke($target, @($X::Lambda($ev.EventHandlerType, $body, $params).Compile())) | Out-Null
}
$timeout = 15000
try {
  $parent.EnableRaisingEvents = $true
  Add-Wake $parent ([System.Diagnostics.Process]) 'Exited'
} catch { $timeout = 1000 }
if ($music) {
  try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
  $type = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $sessionType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSession, Windows.Media.Control, ContentType = WindowsRuntime]
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($type::RequestAsync()))
  $task.Wait(-1) | Out-Null
  $manager = $task.Result
  try { Add-Wake $manager $type 'SessionsChanged' } catch { $timeout = 1000 }
  } catch { $music = $false; [Console]::Out.WriteLine('none'); [Console]::Out.Flush() }
}
$consent = 'Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\'
function Test-InUse($device) {
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($consent + $device + '\\MSTeams_8wekyb3d8bbwe')
  if ($null -eq $key) { return $false }
  try { return ([long]$key.GetValue('LastUsedTimeStart', 0) -gt 0) -and ([long]$key.GetValue('LastUsedTimeStop', 1) -eq 0) } finally { $key.Close() }
}
if ($fullscreen) {
  try {
    $builder = [AppDomain]::CurrentDomain.DefineDynamicAssembly([System.Reflection.AssemblyName]::new('BuddyShell'), 'Run')
    $shellType = $builder.DefineDynamicModule('BuddyShell').DefineType('BuddyShell', 'Public, Class')
    $query = $shellType.DefinePInvokeMethod('SHQueryUserNotificationState', 'shell32.dll', 'Public, Static, PinvokeImpl', 'Standard', [int], [Type[]]@([int].MakeByRefType()), 'Winapi', 'Auto')
    $query.SetImplementationFlags('PreserveSig')
    $shell = $shellType.CreateType()
  } catch { $fullscreen = $false; [Console]::Out.WriteLine('fullscreen 0'); [Console]::Out.Flush() }
}
$canScan = $false
$scan = $false
$ask = $null
if ($windows) {
  $reader = [System.IO.StreamReader]::new([Console]::OpenStandardInput())
  $ask = $reader.ReadLineAsync()
  try {
    $module = [AppDomain]::CurrentDomain.DefineDynamicAssembly([System.Reflection.AssemblyName]::new('BuddyWin'), 'Run').DefineDynamicModule('BuddyWin')
    $winType = $module.DefineType('BuddyWin', 'Public, Class')
    function Add-Native($dll, $name, $ret, [Type[]]$params) {
      $m = $winType.DefinePInvokeMethod($name, $dll, 'Public, Static, PinvokeImpl', 'Standard', $ret, $params, 'Winapi', 'Auto')
      $m.SetImplementationFlags('PreserveSig')
    }
    Add-Native 'user32.dll' 'GetTopWindow' ([IntPtr]) @([IntPtr])
    Add-Native 'user32.dll' 'GetWindow' ([IntPtr]) @([IntPtr], [int])
    Add-Native 'user32.dll' 'IsWindowVisible' ([bool]) @([IntPtr])
    Add-Native 'user32.dll' 'IsIconic' ([bool]) @([IntPtr])
    Add-Native 'user32.dll' 'GetWindowLong' ([int]) @([IntPtr], [int])
    Add-Native 'user32.dll' 'GetWindowThreadProcessId' ([int]) @([IntPtr], [int].MakeByRefType())
    Add-Native 'dwmapi.dll' 'DwmGetWindowAttribute' ([int]) @([IntPtr], [int], [int[]], [int])
    $w = $winType.CreateType()
    $me = [int]$env:BUDDY_PARENT
    $canScan = $true
  } catch { [Console]::Out.WriteLine('windows'); [Console]::Out.Flush() }
}
$base = if ($meeting -or $fullscreen) { 1000 } else { $timeout }
$lastWin = $null
$slowAt = [DateTime]::MinValue
$hooked = $null
$lastMedia = ''
$lastMeeting = ''
$lastFull = ''
$mediaAt = [DateTime]::MinValue
$woke = $true
while ($true) {
  if ($parent.HasExited) { exit }
  $slow = ([DateTime]::UtcNow - $slowAt).TotalMilliseconds -ge ($base - 20)
  if ($slow) { $slowAt = [DateTime]::UtcNow }
  if ($music -and ($woke -or ($timeout -le 1000 -and $slow) -or ([DateTime]::UtcNow - $mediaAt).TotalMilliseconds -ge 15000)) {
    $mediaAt = [DateTime]::UtcNow
    $status = 'none'
    foreach ($s in $manager.GetSessions()) {
      if ($s.SourceAppUserModelId -match 'spotify') {
        if ($timeout -gt 1000 -and -not [object]::ReferenceEquals($s, $hooked)) {
          try { Add-Wake $s $sessionType 'PlaybackInfoChanged'; $hooked = $s } catch { $timeout = 1000 }
        }
        $status = if ($s.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { 'playing' } else { 'paused' }
        break
      }
    }
    if ($status -ne $lastMedia) { [Console]::Out.WriteLine($status); [Console]::Out.Flush(); $lastMedia = $status }
  }
  if ($meeting -and $slow) {
    $mic = Test-InUse 'microphone'
    $cam = Test-InUse 'webcam'
    if (($mic -or $cam) -and [System.Diagnostics.Process]::GetProcessesByName('ms-teams').Length -eq 0) { $mic = $false; $cam = $false }
    $line = 'meeting ' + [int]$mic + ' ' + [int]$cam
    if ($line -ne $lastMeeting) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); $lastMeeting = $line }
  }
  if ($fullscreen -and $slow) {
    $state = 0
    $full = ($shell::SHQueryUserNotificationState([ref]$state) -eq 0) -and $state -ge 2 -and $state -le 4
    $line = 'fullscreen ' + [int]$full
    if ($line -ne $lastFull) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); $lastFull = $line }
  }
  if ($scan) {
    $out = [System.Collections.Generic.List[string]]::new()
    $n = 0
    $h = $w::GetTopWindow([IntPtr]::Zero)
    while ($h -ne [IntPtr]::Zero -and $n -lt 2000) {
      $n++
      if ($w::IsWindowVisible($h) -and -not $w::IsIconic($h) -and (($w::GetWindowLong($h, -20) -band 0xA0) -eq 0)) {
        $owner = 0
        $w::GetWindowThreadProcessId($h, [ref]$owner) | Out-Null
        $cloak = [int[]]@(0)
        $w::DwmGetWindowAttribute($h, 14, $cloak, 4) | Out-Null
        if ($owner -ne $me -and $cloak[0] -eq 0) {
          $r = [int[]]@(0, 0, 0, 0)
          if ($w::DwmGetWindowAttribute($h, 9, $r, 16) -eq 0 -and $r[2] -gt $r[0] -and $r[3] -gt $r[1]) { $out.Add($r -join ',') }
        }
      }
      $h = $w::GetWindow($h, 2)
    }
    $line = 'windows ' + ($out -join ' ')
    if ($line -ne $lastWin) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); $lastWin = $line }
  }
  $poll = if ($scan) { 200 } else { $base }
  $handles = if ($ask) { [System.Threading.WaitHandle[]]@($wake, ([System.IAsyncResult]$ask).AsyncWaitHandle) } else { [System.Threading.WaitHandle[]]@($wake) }
  $i = [System.Threading.WaitHandle]::WaitAny($handles, $poll)
  $woke = $i -eq 0
  if ($i -eq 1) {
    $request = $null
    try { $request = $ask.Result } catch { }
    if ($null -eq $request) { $ask = $null } else {
      $ask = $reader.ReadLineAsync()
      if ($request -eq 'windows 1') {
        $scan = $canScan
        $lastWin = $null
        if (-not $canScan) { [Console]::Out.WriteLine('windows'); [Console]::Out.Flush() }
      } elseif ($request -eq 'windows 0') {
        $scan = $false
        $lastWin = $out = $line = $r = $null
      }
    }
  }
}
`

const RETRY_MS = 5_000
const MAX_RETRY_MS = 60_000

/** O que ler: a música (Spotify), a reunião (Teams), se há um app em tela cheia (modo barra de tarefas) e as janelas. */
export interface WatchFlags {
  music: boolean
  meeting: boolean
  fullscreen: boolean
  /** As posições das janelas abertas: só enquanto um boneco jogado está fora do lugar (`watchWindows`). */
  windows: boolean
}

export interface WatchHandlers {
  media(status: MediaStatus): void
  meeting(reading: MeetingReading): void
  fullscreen(on: boolean): void
  /** Os retângulos das janelas visíveis, em pixels de tela, da frente para trás. */
  windows(rects: Rect[]): void
}

const CLOSED: MeetingReading = { mic: false, cam: false }

/**
 * Liga o watcher com o que `want` pede; para mudar, pare este e ligue outro. Se o PowerShell cair, avisa `none`,
 * "fora de reunião" e "sem tela cheia" e tenta de novo (5 s, 10 s… até 60 s).
 */
export function startMediaWatcher(want: WatchFlags, on: WatchHandlers): { stop(): void; watchWindows(on: boolean): void } {
  let child: ChildProcess | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let failures = 0
  let scanning = false

  /** Escreve um pedido na entrada do processo. Erro (`EPIPE`, processo caído) é ignorado: o `retry` já cuida da queda. */
  const send = (text: string): void => {
    const stdin = child?.stdin
    if (stdin?.writable) stdin.write(text + '\n', () => undefined)
  }

  const retry = (): void => {
    if (stopped || timer) return
    if (want.music) on.media('none')
    if (want.meeting) on.meeting(CLOSED)
    if (want.fullscreen) on.fullscreen(false)
    // Sem leitura nova, nenhum telhado: o boneco cai até a barra.
    if (want.windows) on.windows([])
    timer = setTimeout(() => {
      timer = undefined
      start()
    }, Math.min(MAX_RETRY_MS, RETRY_MS * 2 ** failures++))
  }

  const start = (): void => {
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      windowsHide: true,
      stdio: [want.windows ? 'pipe' : 'ignore', 'pipe', 'ignore'],
      env: {
        ...process.env,
        BUDDY_PARENT: String(process.pid),
        BUDDY_MUSIC: want.music ? '1' : '0',
        BUDDY_MEETING: want.meeting ? '1' : '0',
        BUDDY_FULLSCREEN: want.fullscreen ? '1' : '0',
        BUDDY_WINDOWS: want.windows ? '1' : '0'
      }
    })
    child.stdin?.on('error', () => undefined)
    // Reiniciou com a varredura pedida: pede de novo.
    if (scanning) send('windows 1')
    child.once('error', retry)
    child.once('exit', retry)
    createInterface({ input: child.stdout! }).on('line', (line) => {
      // Uma linha que chega depois do stop() é do processo antigo: ligaria de novo o que acabou de ser desligado.
      if (stopped) return
      const status = parseMediaLine(line)
      const reading = status ? null : parseMeetingLine(line)
      const full = status || reading ? null : parseFullscreenLine(line)
      const rects = status || reading || full !== null ? null : parseWindowsLine(line)
      if (status && want.music) on.media(status)
      else if (reading && want.meeting) on.meeting(reading)
      else if (full !== null && want.fullscreen) on.fullscreen(full)
      else if (rects && want.windows && scanning) on.windows(rects)
      else return
      failures = 0
    })
  }

  start()
  return {
    stop() {
      stopped = true
      clearTimeout(timer)
      child?.kill()
    },
    watchWindows(on) {
      if (!want.windows || on === scanning) return
      scanning = on
      send(on ? 'windows 1' : 'windows 0')
    }
  }
}
