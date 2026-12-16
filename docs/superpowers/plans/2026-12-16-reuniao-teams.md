# Reunião no Teams: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** em reunião do Teams, o card mostra a luz "no ar", os bonecos trocam o fone pelo headset e uma webcam aparece presa no card. A reunião tem prioridade sobre a música.

**Architecture:** o mesmo PowerShell da música também lê no registro do Windows se o Teams está com o microfone ou a câmera abertos e escreve `meeting <mic> <cam>`. O main aplica a regra dos 5 s e manda `{ inMeeting, camera }` em `buddy:meeting`. O renderer desenha a bolinha no card, o headset (camada sobre a animação, como o fone) e a webcam (objeto de cenário com queda e quique).

**Tech Stack:** Electron 45, React 19, TypeScript 7, Vitest 5, PowerShell 5.1 (`Microsoft.Win32.Registry`).

**Spec:** `docs/superpowers/specs/2026-12-16-reuniao-teams-design.md`

## Global Constraints
- Ler só se o microfone e a câmera do Teams estão abertos (`LastUsedTimeStart` > 0 e `LastUsedTimeStop` = 0). Nunca o nome da reunião, os participantes, o áudio ou o vídeo.
- Um processo PowerShell só, para música e reunião. Sem aspas duplas no script e sem `Add-Type` de C#.
- Entrar em reunião é imediato. Sair só acontece 5 000 ms depois (`MEETING_GRACE_MS`). A câmera não tem tolerância.
- Nunca as duas camadas juntas: em reunião não há fone de música, dança nem notinhas.
- A webcam fica dentro de `[card.x, card.x + LEFT_RESERVE]`, no card normal e no compacto.
- Ao abrir o app com reunião em andamento, nada anima a entrada.

## Review Focus
- Ligar e desligar "Reagir à música", "Reagir a reuniões" e "Esconder boneco" em qualquer ordem: o watcher reinicia com as flags certas e não sobra processo.
- Uma linha atrasada do processo antigo, que chega depois do `stop()`, é ignorada (senão o fone volta sozinho).
- O Teams fecha com o microfone aberto: o registro fica preso em "em uso", mas sem o processo `ms-teams` não conta como reunião.
- A troca de fone por headset e de volta não pisca e não deixa as duas camadas juntas, nem por um quadro.
- A haste do microfone fica dentro do quadro e sobre o corpo, em todos os quadros de todas as animações.

---

### Task 1: Regras puras (shared)
**Files:** Create `src/shared/meeting.ts`, `src/shared/meeting.test.ts`; Modify `src/shared/types.ts`
**Produces:**
- `interface MeetingReading { mic: boolean; cam: boolean }`
- `interface MeetingState { inMeeting: boolean; camera: boolean }`
- `MEETING_GRACE_MS = 5_000`
- `parseMeetingLine(line: string): MeetingReading | null`
- `class MeetingTracker { set(r: MeetingReading, now: number): void; reset(): void; state(now: number): MeetingState }`
- `type Overlay = 'meeting' | 'music' | 'none'`
- `overlayFor(music: MusicState | null, meeting: MeetingState | null): Overlay`
- [ ] Testes:
  - `parseMeetingLine` aceita `meeting 1 0`, também com espaços e CRLF, e recusa `meeting 2 0`, `meeting 1` e `playing`.
  - Microfone aberto entra na hora. A câmera sozinha também entra.
  - Ao fechar tudo, continua em reunião até 4 999 ms e sai em 5 000. Abrir de novo dentro dos 5 s não sai.
  - `camera` acompanha `cam` sem tolerância. `reset()` zera na hora.
  - `overlayFor`: reunião vence a música, a música vale com `headphones`, e o resto (inclusive `null`) dá `none`.
- [ ] Implementar. `npx vitest run src/shared/meeting` passa.

### Task 2: Watcher e main
**Files:** Modify `src/main/media.ts`, `src/main/index.ts`, `src/main/settings.ts` (`meeting: true`), `src/main/tray.ts` ("Reagir a reuniões"; `applyMusic` vira `applyWatcher`), `src/preload/index.ts` (`onMeeting`), `src/shared/types.ts` (`BuddyApi.onMeeting`)
**Produces:** `startMediaWatcher(want: { music: boolean; meeting: boolean }, on: { media(s: MediaStatus): void; meeting(r: MeetingReading): void }): { stop(): void }`; canal `buddy:meeting` com `MeetingState`.
- [ ] O script recebe `BUDDY_MUSIC` e `BUDDY_MEETING`. Só carrega o WinRT com a música ligada. Com a reunião ligada, acorda a cada 1 s e lê as duas chaves com `Microsoft.Win32.Registry`. Quando o registro diz "em uso", confere o processo `ms-teams`.
- [ ] Com a reunião ligada, o Spotify só é consultado quando o evento acorda o laço, ou a cada 15 s.
- [ ] Ao cair, o script avisa `none` e `{ mic: false, cam: false }` para o que estava ligado. Ignora linhas depois do `stop()`.
- [ ] O main manda `buddy:meeting` só quando muda, reavalia 5 s depois de fechar e reenvia no `buddy:ready`.
- [ ] O `applyWatcher` reinicia o processo quando as flags mudam. Desligar a reunião manda `{ false, false }` na hora.
- [ ] Rodar o script à mão, fora de reunião: escreve `meeting 0 0`.

### Task 3: Mock e debug
**Files:** Modify `src/main/mock.ts`, `src/main/mock.test.ts`, `src/renderer/src/components/DebugPanel.tsx`, `src/renderer/src/App.tsx`
**Produces:** `MEETING_CYCLE`; `mockMeeting(t: number): MeetingReading`; `startMock(onUsage, onCrew, onMedia, onMeeting)`.
- [ ] Ciclo de 70 s: 20 s sem reunião, 15 s com o microfone, 15 s com microfone e câmera, 20 s sem reunião. A música alterna a cada 25 s, então as combinações mudam de uma volta para a outra.
- [ ] Teste: o ciclo passa pelas quatro fases na ordem.
- [ ] Debug: "reunião" força `{ true, false }` e "câmera" alterna a câmera dentro da reunião forçada.

### Task 4: Luz "no ar"
**Files:** Modify `src/renderer/src/components/UsageCard.tsx`, `src/renderer/src/styles.css`, `src/renderer/src/format.ts` (+ teste)
**Produces:** `meetingLabel(m: MeetingState): string`.
- [ ] A bolinha `.onair` aparece no canto superior esquerdo, nos dois modos, com `role="status"`, `aria-label` e `title`.
- [ ] O pulso de 1,5 s para com `prefers-reduced-motion`, exceto com `.onair--force` ("Forçar animações").

### Task 5: Headset
**Files:** Create `src/renderer/src/sprites/headset.ts`, `headset.test.ts`; Modify `sprites/types.ts` (`covers`), `sprites/draw.ts` (cor `r`, `covers` no `fromMatrices`), `sprites/music.ts`, `components/Buddy.tsx`, `components/Crew.tsx`
**Produces:** `HEADSET`; `BOOM`; `Animation.covers?(frame, x, y): boolean`; `type Gear = 'phones' | 'headset'`; `gearFor(overlay: Overlay): Gear | null`; `gearPose(from: Gear | null, to: Gear | null, changedAt: number, now: number): { gear: Gear | null; pose: PhonesPose }`; `headsetPixels(head, pose)`; `drawHeadset(ctx, head, pose, covered)`.
- [ ] Testes:
  - `gearPose`: só entrar, só sair, trocar (sai em 500 ms e depois entra) e `-Infinity` cai direto na pose final.
  - Em todos os quadros de `ANIMATIONS`, todos os pixels do headset ficam dentro de 32×32.
  - Sobre um objeto (livro, notebook, lupa, caixa), o objeto continua por cima: a haste passa por trás. Fora dos objetos, o microfone fica sobre o rosto. Pelo menos 1 pixel da haste aparece em todo quadro.
- [ ] `Buddy`: a camada vem de `overlayFor`. A troca é animada só depois que música e reunião chegaram do main. A dança só acontece com o fone de música na cabeça.

### Task 6: Webcam
**Files:** Create `src/renderer/src/sprites/webcam.ts`, `src/renderer/src/components/Webcam.tsx`; Modify `world.ts` (`webcamSpot`), `world.test.ts`, `Crew.tsx`, `App.tsx`
**Produces:** `webcam: Animation` (quadros: fechada, meio aberta, aberta com o LED aceso); `DROP_MS`; `dropOffset(elapsed: number, height: number): number`; `shutterFrame(open: boolean, changedAt: number, now: number): number`; `webcamSpot(card: Rect): Spot`.
- [ ] Testes:
  - `dropOffset` começa em `-height`, termina em 0, nunca passa para baixo de 0 e quica duas vezes.
  - `shutterFrame` passa 0 → 1 → 2 e volta.
  - A webcam cabe em `[card.x, card.x + LEFT_RESERVE]` nos dois cards.
- [ ] O componente usa um laço de `requestAnimationFrame`, como o `Buddy`, e só redesenha quando a posição ou o quadro mudam. Com movimento reduzido, não cai.

### Task 7: Verificação e docs
- [ ] `npm run typecheck`, `npm test`.
- [ ] README: tabela da bandeja, seção "Reunião" (no estilo de "Música"), "Privacidade e segurança", e a nota sobre o mudo e a chamada de teste. CLAUDE.md: restrição de privacidade da reunião e a regra de uma camada só.
- [ ] `npm run dev:mock` com capturas: sem reunião com música, headset com a câmera desligada, câmera ligada, a volta da música e o modo compacto.
