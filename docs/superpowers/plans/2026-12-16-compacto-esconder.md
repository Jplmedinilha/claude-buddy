# Modo compacto e esconder bonequinho: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** opções "Esconder boneco" e "Modo compacto" na bandeja.

**Architecture:** a geometria do card vira função do modo (`cardFor`); o mundo do bonequinho recebe o card; o renderer escolhe card e o que mostrar pelas preferências vindas do main.

**Tech Stack:** Electron 45, React 19, TypeScript 7, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-16-compacto-esconder-design.md`

## Global Constraints
- Card normal inalterado: `{ x: 100, y: 146, w: 360, h: 104 }`. Compacto: `{ x: 100, y: 206, w: 200, h: 44 }` (mesmo canto inferior esquerdo).
- Barra vermelha acima de 80% também no compacto.

## Review Focus
- Ligar o compacto com o bonequinho em cima do card: ele não pode ficar flutuando na altura antiga.
- Da cadeira ao trabalho em ≤ 2,5 s também no compacto; o pulo não atravessa o card menor.
- Esconder com música tocando: watcher para; mostrar de novo: volta a ler.
- Avisos (sem login, login expirado, sem conexão) cabem no card compacto.
- Leitor de tela: cada barra do compacto tem nome e valor.

---

### Task 1: Geometria e mundo em função do card
**Files:** Modify `src/shared/layout.ts`, `src/renderer/src/world.ts`, `world.test.ts`
**Produces:** `type Rect = { x; y; w; h }`; `cardFor(compact: boolean): Rect`; `floorY(floor, card)`, `spotFor(state, card)`, `pathTo(from, to, card)`.
- [ ] Testes existentes rodam para os dois cards (`describe.each`); trabalho fica em cima do card; ≤ 2,5 s; pulo não entra no card.
- [ ] Implementar.

### Task 2: Preferências, bandeja e música
**Files:** Modify `src/main/settings.ts`, `tray.ts`, `index.ts`, `src/shared/types.ts`
- [ ] `hideBuddy`, `compact` (padrão `false`) em `Settings` e `WidgetPrefs`; itens "Esconder boneco" e "Modo compacto"; watcher roda só com `music && !hideBuddy`.

### Task 3: Renderer
**Files:** Modify `App.tsx`, `components/Buddy.tsx`, `components/UsageCard.tsx`, `styles.css`
- [ ] `Buddy`/`Prop` recebem o card; ao trocar de card, ele reaparece no lugar do estado atual.
- [ ] `UsageCard` compacto: duas barras com `title`/`aria-label` detalhados; aviso em uma linha; nota como pontinho.
- [ ] Captura do app nos 4 modos.

### Task 4: Verificação e docs
- [ ] `npm run typecheck`, `npm test`, `npm run build`; README (bandeja) e `docs/plan.md`.
