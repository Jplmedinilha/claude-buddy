# Vários bonecos, um por sessão: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um bonequinho por sessão do Claude Code (até 3), cada um com sua cor, que trocam de lugar e fazem cenas a dois sem nunca se sobrepor.

**Architecture:** o `SessionTracker` do main devolve `CrewMember[]` (slot + estado) pelo canal `buddy:crew`. No renderer, o palco puro (`stage.ts`) distribui pontos de trabalho e de descanso e escolhe as cenas. Cada `Buddy` anda até o `Goal` que recebe e avisa quando chega.

**Tech Stack:** Electron 45, React 19, TypeScript 7, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-16-varios-bonecos-design.md`

## Global Constraints
- No máximo 3 bonecos (`MAX_BUDDIES`).
- Com um boneco só, o comportamento é o de antes: só a cadeira de sempre e o ponto de trabalho perto dela, sem cenas nem trocas.
- O corpo de um boneco nunca encosta em nada de outro, nem numa cena a dois (aí os corpos continuam separados).
- Ninguém para nem faz cena no canto esquerdo da borda de cima do card (`LEFT_RESERVE`, da webcam).
- O hook continua mandando só `hook_event_name`, `session_id` e `tool_name`.

## Review Focus
- Ligar o modo compacto no meio de uma cena: ninguém pode andar no ar até a posição antiga.
- Sessão que fecha no meio de uma cena: a cena acaba e o outro volta para o lugar dele.
- Quem ajuda e cuja sessão começa a trabalhar larga a cena na hora.
- Abrir o app com sessões em andamento: os bonecos aparecem no lugar, sem entrar andando.
- Janela escondida ou sem quadros: a cena acaba sozinha (25 s).

---

### Task 1: Sessões → bonecos (shared + main)
**Files:** Modify `src/shared/types.ts`, `src/shared/sessions.ts`, `sessions.test.ts`, `src/main/index.ts`, `src/main/mock.ts`, `mock.test.ts`, `src/preload/index.ts`, `scripts/hooks.mjs`
**Produces:**
- `MAX_BUDDIES = 3`
- `interface CrewMember { slot: number; state: BuddyState }`
- `SessionTracker.crew(now): CrewMember[]`
- `sameCrew(a, b)`
- `GONE_AFTER_MS = 30 min`
- canal `buddy:crew`
- `SessionStart` em `HOOK_EVENTS` e `EVENTS`
- `mockCrew(t)`
- [ ] Testes: um boneco por sessão; o slot não muda quando outra fecha; sem sessões fica o último slot; lotado cede o mais antigo e volta quando outra fecha; 3 min → idle, 30 min → some; `SessionStart` não apaga o estado depois de `/compact`.

### Task 2: Geometria e sprites
**Files:** Modify `src/shared/layout.ts` (WIN 600), `src/renderer/src/world.ts`, `sprites/draw.ts`, `sprites/types.ts`, `sprites/index.ts`; Create `sprites/perched.ts`, `sprites/scenes.ts`
**Produces:**
- `placesFor(card): Places` (`rest`, `work`, `meet` e `exit`)
- `LEFT_RESERVE`
- `TINTS` e `colorOf(idx, tint)`
- `boundsOf(frames, originX)`
- `Animation.draw(ctx, frame, tint?)`, `Animation.baseY` e `Animation.bounds`
- as animações `perched`, `helping`, `holding`, `patting`, `toasting` e `highFive`
- [ ] Testes: 3 lugares de cada tipo nos dois cards; nenhum ponto nem caminho no canto da webcam; da cadeira ao trabalho em ≤ 2,5 s; cores laranja e diferentes; cabeça em todos os quadros.
- [ ] Folha de contato com as duplas na distância da cena (mãos, garrafas e varetinha se encontrando).

### Task 3: Palco
**Files:** Create `src/renderer/src/stage.ts`, `stage.test.ts`
**Produces:**
- `class Stage { setCard, setMotion, setCrew, tick, arrived, play, cast }`
- `Goal` e `goalKey`
- `SCENE_GAP`
- [ ] Testes: cada cena (posição, lado, espelho e relógio comum); acaba quando a condição quebra; tempo contado depois da chegada; movimento reduzido sem cenas; troca de lugar; entrar e sair; trocar o card; sorteio com semente sem ninguém se encostar e passando pelas 5 cenas.

### Task 4: Renderer
**Files:** Modify `components/Buddy.tsx`, `App.tsx`, `components/DebugPanel.tsx`, `styles.css`; Create `components/Crew.tsx`, `debug.ts`, `debug.test.ts`
- [ ] `Buddy` segue um `Goal`: refaz o caminho no meio de uma caminhada (nunca no meio de um pulo), levanta da cadeira para o lado dela, avisa a chegada e desenha com a cor do slot.
- [ ] `Crew` liga o palco aos bonecos e às cadeiras (a segunda só com 2 ou mais).
- [ ] Debug: quantidade de bonecos e botões das cenas.
- [ ] `npm run dev:mock` + capturas.

### Task 5: Verificação e docs
- [ ] `npm run typecheck` e `npm test`.
- [ ] README (seção "Várias sessões", integração, debug, sprites) e CLAUDE.md (IPC `crew`, palco, cores).
