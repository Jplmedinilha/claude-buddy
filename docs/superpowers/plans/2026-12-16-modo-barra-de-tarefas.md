# Modo barra de tarefas: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um modo em que o widget vira uma faixa presa em cima da barra de tarefas, com os bonecos e as barras de uso.

**Architecture:** uma janela transparente sempre por cima, do tamanho da barra de tarefas, posicionada sobre ela. O main calcula a área da barra (diferença entre `bounds` e `workArea`), a escala inteira da pixel art e a largura da faixa. O renderer recebe a altura em `WidgetPrefs.taskbar` e desenha `TaskbarStrip`.

**Tech Stack:** Electron 45 (`screen`, `setBounds`, `setAlwaysOnTop`), React 19, TypeScript 7, Vitest 5, PowerShell 5.1.

**Spec:** `docs/superpowers/specs/2026-12-16-modo-barra-de-tarefas-design.md`

## Global Constraints
- Nada de `SetParent` nem de código nativo: só APIs do Electron e o PowerShell que já existe.
- Pixel art com escala inteira em pixels de tela.
- Os bonecos nunca passam da altura da barra.
- Em tela cheia, a faixa some.
- O modo normal continua igual, inclusive a posição salva.

## Review Focus
- A faixa nunca sai da barra de tarefas: arrasto e reposição presos a ela, também depois de mudar a escala ou o monitor.
- A pílula continua legível em barra de tarefas clara.
- O timer de "manter por cima" só roda no modo barra de tarefas.
- O `fullscreen` do PowerShell só é lido com o modo ligado.

---

### Task 1: Regras puras (shared)
**Files:** Create `src/shared/taskbar.ts`, `src/shared/taskbar.test.ts`
**Produces:** `findTaskbar(bounds: Rect, workArea: Rect): TaskbarRect`; `stripLayout(height: number, scale: number, buddies: boolean): StripLayout`; `trayEdge(taskbar: TaskbarRect, icon: Rect | null): number | undefined`; `stripBounds(taskbar: TaskbarRect, width: number, savedRight?: number, tray?: number): Rect`; `dragStrip(taskbar, width, x): { bounds; right }`; `slotX(layout: StripLayout, i: number): number`; `parseFullscreenLine(line: string): boolean | null`.
- [ ] Testes:
  - Barra embaixo e em cima.
  - Oculta automaticamente e na vertical: vai para a borda de baixo, com 48.
  - Unidade em 100%, 125%, 150%, 175%, 200% e 250%: o boneco cabe na altura com folga.
  - Barra pequena: sem bonecos, só a pílula.
  - A faixa nunca sai da barra, com ou sem posição salva.
  - Os lugares dos bonecos não encostam na pílula nem uns nos outros.

### Task 2: Desenho compartilhado do boneco
**Files:** Create `src/renderer/src/sprites/paint.ts`; Modify `src/renderer/src/components/Buddy.tsx`
- [ ] `GearTrack` (troca de fone e headset com animação), `lookAt` e `paintLook` (quadro, fone, headset, dança), usados pelo `Buddy` e pela faixa.

### Task 3: Main
**Files:** Create `src/main/placement.ts`; Modify `src/main/window.ts`, `src/main/mouse.ts`, `src/main/media.ts`, `src/main/settings.ts`, `src/main/tray.ts`, `src/main/index.ts`, `src/shared/types.ts`
- [ ] Settings `taskbar` e `taskbarRight` (borda direita: a pílula fica parada quando os bonecos somem). `WidgetPrefs.taskbar`.
- [ ] Posição nos dois modos. Arrasto preso à barra. Reposição quando a tela muda.
- [ ] Manter por cima a cada 500 ms, só no modo barra de tarefas.
- [ ] PowerShell: `BUDDY_FULLSCREEN`, linha `fullscreen 0|1`. Faixa some em tela cheia.
- [ ] Bandeja: "Modo barra de tarefas". "Modo compacto" desabilitado com ele ligado.

### Task 4: Renderer
**Files:** Create `src/renderer/src/components/TaskbarStrip.tsx`; Modify `src/renderer/src/App.tsx`, `src/renderer/src/styles.css`
- [ ] Pílula com as duas barras, tooltips com a conta, luz "no ar" e avisos.
- [ ] Bonecos lado a lado na escala da faixa. Parado = na cadeira de praia.

### Task 5: Verificação e docs
- [ ] `npm run typecheck`, `npm test`.
- [ ] README: Bandeja, seção "Modo barra de tarefas" com as limitações. CLAUDE.md: arquitetura do modo. `docs/plan.md`: decisões.
- [ ] `npm run dev:mock` com o modo ligado:
  - captura da faixa sobre a barra de tarefas;
  - arrasto;
  - clique na barra de tarefas e a faixa voltando para cima.
