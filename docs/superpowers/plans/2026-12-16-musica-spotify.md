# Bonequinho curte música: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** com o Spotify tocando, o bonequinho põe fone de ouvido, balança e solta notinhas por cima de qualquer animação.

**Architecture:** o main lê a central de mídia do Windows (processo PowerShell de vida longa) e decide `{ playing, headphones }` com a regra dos 5 s; o renderer desenha fone, balanço e notinhas como camada sobre a animação atual, usando a cabeça achada pela fita do chapéu.

**Tech Stack:** Electron 45, React 19, TypeScript 7, Vitest 5, PowerShell 5.1 (WinRT `GlobalSystemMediaTransportControlsSessionManager`).

**Spec:** `docs/superpowers/specs/2026-12-16-musica-spotify-design.md`

## Global Constraints
- Só o Spotify (`SourceAppUserModelId` contém "spotify", sem diferenciar maiúsculas).
- Fone sai 5 000 ms depois da última vez tocando (`HEADPHONES_GRACE_MS`).
- Balanço: ciclo de 1 000 ms, deslocamento de no máximo 1 px de arte.
- Sem balanço nem notinhas em `waving` e `dizzy`; nem com movimento reduzido sem "Forçar animações".
- Nunca registrar nem exibir o nome da música.
- O processo PowerShell não pode sobreviver ao app (confere o PID do pai a cada volta).

## Review Focus
- Spotify fechado com o app aberto: status `none` → mesmo caminho da pausa (fone sai em 5 s).
- PowerShell morre ou não existe: o app segue sem música, tenta de novo com espera crescente (5 s → 60 s), sem travar nem logar em loop.
- Desligar "Reagir à música" com fone na cabeça: fone sai na hora (com a animação de tirar).
- Toda animação tem cabeça em todos os quadros (senão o fone pisca): teste cobre `ANIMATIONS` inteiro.
- App iniciando com música já tocando: fone já na cabeça, sem animação de pôr.

---

### Task 1: Regra do fone e leitura do status (shared)
**Files:** Create `src/shared/music.ts`, `src/shared/music.test.ts`; Modify `src/shared/types.ts`
**Produces:** `type MediaStatus = 'playing'|'paused'|'none'`; `interface MusicState { playing: boolean; headphones: boolean }`; `HEADPHONES_GRACE_MS = 5_000`; `parseMediaLine(line: string): MediaStatus | null`; `class MusicTracker { set(status: MediaStatus, now: number): void; reset(): void; state(now: number): MusicState }`.
- [ ] Testes: tocando → `{true,true}`; pausa → `{false,true}` até 4 999 ms, `{false,false}` em 5 000; voltar a tocar dentro dos 5 s mantém o fone; `none` = pausa; `reset()` → `{false,false}` na hora; `parseMediaLine` aceita as 3 palavras (com espaços/CRLF) e devolve `null` para o resto.
- [ ] Implementar; `npx vitest run src/shared/music` passa.

### Task 2: Cabeça das animações
**Files:** Modify `src/renderer/src/sprites/types.ts`, `draw.ts`; Test `sprites/sprites.test.ts`
**Produces:** `Animation.head?(frame: number): { x: number; y: number } | null` (canto superior esquerdo do `BODY`).
- [ ] Testes: `compose(...standing())` → `head(0)` = `{ x: 8, y: 18 }`; frame sem chapéu → `null`; toda animação de `ANIMATIONS` tem cabeça em todos os quadros.
- [ ] `fromMatrices` acha a linha com 6 pixels `H` seguidos: `{ x: col - 5, y: row - 2 }`.

### Task 3: Camada de música (desenho)
**Files:** Create `src/renderer/src/sprites/music.ts`, `music.test.ts`
**Produces:** `PhonesPose = 'off'|'high'|'low'|'on'`; `phonesPose(on: boolean, changedAt: number, now: number): PhonesPose` (250 ms por quadro); `grooveOffset(t: number): { dx: number; dy: number }`; `noteAt(t: number): { x: number; y: number } | null` (relativo à cabeça); `NO_GROOVE: readonly AnimName[]`; `drawMusic(ctx, head, pose, note)`.
- [ ] Testes: `phonesPose` pôr = high → low → on, tirar = low → high → off, `changedAt = -Infinity` → pose final; `grooveOffset` passa por 4 posições em 1 000 ms e nunca passa de 1 px; `noteAt` devolve nota só durante a vida dela e alterna o lado.
- [ ] Desenhar fone (arco `G`, conchas `u/U`) e nota (`s`); conferir no preview.

### Task 4: Watcher do Windows + main + bandeja
**Files:** Create `src/main/media.ts`; Modify `src/main/index.ts`, `settings.ts` (`music: true`), `tray.ts` ("Reagir à música"), `mock.ts`, `src/preload/index.ts` (`onMusic`), `src/shared/types.ts` (`BuddyApi.onMusic`)
**Produces:** `startMediaWatcher(onStatus: (s: MediaStatus) => void): { stop(): void }`; canal `buddy:music` com `MusicState`.
- [ ] Script PowerShell sem aspas duplas, via `-Command`, sai se o PID do pai sumir; reinício com espera 5 s → 60 s.
- [ ] main manda `buddy:music` só quando muda, reavalia 5 s depois da pausa, reenvia no `buddy:ready`; desligar na bandeja para o watcher e manda `{false,false}`.
- [ ] mock: alterna tocando/pausado a cada 25 s.
- [ ] Rodar o script à mão: imprime `paused` ou `none` com o Spotify parado.

### Task 5: Renderer
**Files:** Modify `src/renderer/src/App.tsx`, `components/Buddy.tsx`, `components/DebugPanel.tsx`
- [ ] `Buddy` recebe `music`; no loop: pose do fone, balanço (fora de `NO_GROOVE` e sem movimento reduzido), nota; redesenha quando qualquer um muda.
- [ ] Debug: botão "música" força `{ playing: true, headphones: true }`.
- [ ] `npm run dev:mock` + capturas: pôr fone, dançar trabalhando, dançar na cadeira, tirar o fone.

### Task 6: Verificação e docs
- [ ] `npm run typecheck`, `npm test`, `npm run build`.
- [ ] README (bandeja + seção "Música") e `docs/plan.md` ("Música: decisões").
