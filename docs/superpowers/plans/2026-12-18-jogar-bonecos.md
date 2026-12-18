# Jogar os bonecos pela tela: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** segurar um boneco, jogá-lo para qualquer monitor e vê-lo voltar bravo, pelas janelas e pela barra de tarefas.

**Architecture:** a simulação (voo, queda, caminho de volta) é uma classe pura em `shared/flight.ts`. O main a avança a cada 16 ms e move uma janelinha transparente que desenha o boneco. O boneco do widget fica invisível enquanto isso e informa a posição dos pés, que é o alvo da volta. O PowerShell que já existe passa a ler a posição das janelas quando o main pede.

**Tech Stack:** Electron 45, React 19, TypeScript 7, Vitest 5, PowerShell 5.1 (user32 e dwmapi por `DefinePInvokeMethod`).

**Spec:** `docs/superpowers/specs/2026-12-18-jogar-bonecos-design.md`

## Global Constraints
- Das janelas, só posição e tamanho. Nunca título, programa ou conteúdo; nada guardado nem logado.
- Sem dependência nova, sem código nativo, sem `Add-Type`. O script do PowerShell não pode ter aspas duplas.
- `src/shared` sem DOM e sem `node:*`. Comentários, textos e nomes de teste em português; sem ponto e vírgula, aspas simples, 2 espaços.
- Todo `ipcMain.on` confere quem mandou e valida o valor.
- Coordenadas em DIP. O PowerShell devolve pixels de tela; o main converte com `screen.screenToDipPoint`.
- Commits só com a autorização do usuário.

## Review Focus
- Monitores com alturas diferentes (o de hoje: chão em 1032, 1080 e 1267): ele pula de um chão para o outro e chega. Task 1.
- Sessão encerrada, ou bonecos escondidos, com ele no ar ou na mão: o voo acaba e a janelinha some. Task 4.
- Leitura das janelas atrasada ou PowerShell caído: sem telhado, ele cai até a barra. Task 1.
- Janela que não para de se mexer embaixo dele: em 15 s ele pula para casa. Task 1.
- Clique curto com a mão tremida (menos de 4 px): pulinho com coração, nunca um arremesso. Task 5.

---

### Task 1: Simulação do voo e da volta (`shared/flight.ts`)
**Files:** Create `src/shared/flight.ts`, `src/shared/flight.test.ts`

**Produces:**
```ts
export interface Point { x: number; y: number }
export interface Land extends Rect { ground: number }          // um monitor; `ground` = base da workArea
export interface Roof { x1: number; x2: number; y: number }
export type FlightAnim = 'flailing' | 'dizzy' | 'angry' | 'stomping'
export interface FlightPose extends Point { anim: FlightAnim; flip: boolean; done: boolean }  // (x, y) = pés
export function roofsOf(windows: readonly Rect[], lands: readonly Land[]): Roof[]   // `windows` da frente para trás
export function parseWindowsLine(line: string): Rect[] | null  // 'windows l,t,r,b l,t,r,b'
export class Flight {
  constructor(lands: readonly Land[], home: Point, now: number)
  hold(feet: Point, now: number): void          // a cada quadro, na mão; guarda as amostras
  release(now: number): void
  setRoofs(roofs: readonly Roof[]): void
  setHome(home: Point): void
  hurry(now: number): void                       // pula direto para casa; na mão, vale ao soltar
  step(now: number): FlightPose
}
```
Valores: `DIZZY_MS = 1_500`, `ANGRY_MS = 2_000`, `WALK_MAX_MS = 8_000`, `GIVE_UP_MS = 15_000`, `MIN_SPEED = 90` px/s, gravidade 2 600 px/s², velocidade inicial máxima 3 500 px/s, quique na parede ×−0,6 e no chão ×−0,35 (só acima de 600 px/s), velocidade medida nos últimos 100 ms. Pulo: 520 ms, arco de 40 DIP. Passo interno limitado a 32 ms por `step`, subdividido para não atravessar telhado.

- [ ] **Step 1: testes de `roofsOf` e `parseWindowsLine`**
  - Janela maximizada (topo no topo do monitor) não dá telhado; janela solta dá um de ponta a ponta.
  - Janela da frente cobrindo o meio do topo: sobram dois trechos. Trecho com menos de 60 de largura, ou a menos de 60 do topo ou do chão do monitor: fora.
  - Telhado que passa de um monitor para outro é cortado na borda.
  - `parseWindowsLine('windows 0,0,10,20 -5,1,5,9')` = `[{x:0,y:0,w:10,h:20},{x:-5,y:1,w:10,h:8}]`; `'windows'` = `[]`; `'windows 1,2,3'`, `'playing'` e `'windows a,b,c,d'` = `null`; CRLF aceito.
- [ ] **Step 2: rodar e ver falhar** — `npx vitest run src/shared/flight.test.ts`, FAIL por módulo inexistente.
- [ ] **Step 3: implementar as duas funções.** Rodar: PASS.
- [ ] **Step 4: testes do `Flight`**, com um auxiliar `run(flight, from, ms)` que chama `step` a cada 16 ms e devolve as poses. `lands` = os três monitores de hoje: `{-1920,0,1920,1080,ground 1080}`, `{0,0,1920,1080,ground 1032}`, `{1920,187,1920,1080,ground 1267}`.
  - Na mão: os pés seguem `hold`, anim `flailing`.
  - Solto parado em (500, 300), sem telhado: pousa em y = 1032, `x` igual. Com telhado `{400,900,600}`: pousa em 600.
  - Jogado para a direita a 3 000 px/s do monitor do meio: passa para o da direita. Jogado contra a borda de fora: nunca sai de `x` entre −1920 e 3840.
  - Depois de pousar: `dizzy` por 1 500 ms, `angry` por 2 000 ms, depois `stomping`.
  - Volta de cada um dos três monitores até `home` (1500, 1000): termina com `done` e `(x, y)` = `home`, com a caminhada em até 8 000 ms.
  - Na volta a partir do telhado `{400,900,600}` com casa à direita: anda até 900, cai e segue em 1032.
  - `flip` aponta para o lado em que ele anda.
  - Telhado some com ele em cima (`setRoofs([])`): cai até 1032.
  - Telhado que alterna a cada 200 ms: `done` em até 15 000 ms depois de começar a voltar, mais um pulo.
  - `setHome` no meio da volta: termina no lugar novo.
  - `hurry` tonto: `done` em até 600 ms. `hurry` na mão: continua na mão; depois de `release`, `done` em até 600 ms.
  - `step` com salto de 5 s no relógio (PC suspenso): posição finita e dentro dos monitores, e termina.
  - Ponto fora de todos os monitores (monitor desconectado): pula para casa.
- [ ] **Step 5: rodar e ver falhar. Step 6: implementar `Flight`.** Estados: `held`, `air`, `stand` (com o humor `dizzy`, `angry`, `back`) e `hop`. Na volta, no chão: anda para `home.x`; na borda do monitor, pula para o chão do monitor vizinho que contém `home.x`, senão o de chão mais próximo; sem vizinho, pula para casa.
- [ ] **Step 7: rodar** `npx vitest run src/shared/flight.test.ts`: PASS. `npm run typecheck` limpo.

### Task 2: Ler a posição das janelas (`main/media.ts`)
**Files:** Modify `src/main/media.ts`, `src/main/index.ts` (`wanted`, `applyWatcher`)

**Consumes:** `parseWindowsLine`. **Produces:** `WatchFlags.windows: boolean`; `WatchHandlers.windows(rects: Rect[]): void` (pixels de tela, da frente para trás); `startMediaWatcher(...)` devolve `{ stop(): void; watchWindows(on: boolean): void }`.

- [ ] **Step 1:** no script, com `BUDDY_WINDOWS = 1`: ler pedidos com `ReadLineAsync` de um `StreamReader` sobre `OpenStandardInput`, esperar com `WaitHandle.WaitAny` (o `$wake` e o pedido) e, entre `windows 1` e `windows 0`, varrer a cada 200 ms. Entrada fechada (`$null`): parar de ler pedidos, sem girar o laço. Com a varredura ligada, música, reunião e tela cheia mantêm o ritmo de hoje.
  - Varredura: `GetTopWindow` e `GetWindow(h, 2)`, até 2 000 janelas. Só visíveis, não minimizadas, sem `WS_EX_TRANSPARENT` nem `WS_EX_TOOLWINDOW` (`0xA0`), não ocultas pelo DWM (atributo 14), com área, de outro processo que não `BUDDY_PARENT`. Retângulo: `DwmGetWindowAttribute` 9. Escreve `windows …` só quando muda; `windows 1` zera o último valor, para a primeira resposta sempre sair.
  - Falha ao montar as funções: escreve `windows` (lista vazia) e segue com o resto.
- [ ] **Step 2:** `watchWindows` escreve na entrada do processo e lembra o pedido: se o PowerShell reiniciar, pede de novo. Erro de escrita (`EPIPE`) é ignorado, porque o `retry` já cuida da queda.
- [ ] **Step 3:** `wanted().windows` = `settings.life.poke && !settings.clickThrough && !settings.hideBuddy`, e entra na comparação do `applyWatcher`. No mock, o processo roda só com `windows`. `applySetting` chama `applyWatcher` também ao mudar `life`, `clickThrough` e `hideBuddy`.
- [ ] **Step 4: conferir com o processo de verdade.** Script no scratchpad que abre o watcher, pede as janelas, espera uma resposta, desliga e confere que nada mais chega e que o processo encerra. Esperado: resposta em menos de 500 ms depois do pedido. Testes e typecheck passam.

### Task 3: Desenhos novos
**Files:** Create `src/renderer/src/sprites/angry.ts`; Modify `sprites/index.ts`; Test `sprites/sprites.test.ts`

**Produces:** em `MOVES`, `THROW_MOVES = ['flailing', 'angry', 'stomping'] as const`, com as três em `ANIMATIONS`.

- [ ] **Step 1: teste:** `FlightAnim` inteiro existe em `ANIMATIONS`; `angry` e `stomping` têm pixels `r` em todos os quadros; `flailing` não tem. Os testes que percorrem `ANIMATIONS` cobrem cabeça, camadas e headset. Ver falhar.
- [ ] **Step 2: desenhar**, 4 quadros cada, com a origem de `standing`:
  - `flailing`: braços para cima (`armsUp`) alternando com abaixados, pernas em `strideA` e `strideB`, 8 fps.
  - `angry`: `BODY` com as bochechas e a testa em `r`, sobrancelhas `k` inclinadas, um pé batendo e fumacinha `w`/`G` dos dois lados do chapéu, 6 fps.
  - `stomping`: a caminhada de `walk` com o mesmo rosto e a fumacinha, 8 fps.
- [ ] **Step 3:** `npx vitest run src/renderer/src/sprites`: PASS. Gerar um PNG ampliado dos quadros no scratchpad e olhar.

### Task 4: A janelinha do voo
**Files:** Create `src/main/flight.ts`, `src/renderer/src/components/FlyingBuddy.tsx`; Modify `src/main/window.ts`, `src/main/index.ts`, `src/preload/index.ts`, `src/shared/types.ts`, `src/shared/flight.ts`, `src/renderer/src/main.tsx`

**Consumes:** `Flight`, `roofsOf`, `watchWindows`. **Produces:**
```ts
// shared/flight.ts
export interface Grab { slot: number; size: number; x: number; y: number; still: boolean }  // size = lado do quadro em DIP; (x, y) = pés, na janela do widget
export interface FlightLook { slot: number; size: number; anim: FlightAnim; flip: boolean }
export function parseGrab(raw: unknown): Grab | null     // slot inteiro em [0, BUDDY_LIMIT), size em [16, 256], x e y finitos
export function parsePoint(raw: unknown): Point | null
// BuddyApi
grab(g: Grab): void                                // buddy:grab
throwBuddy(): void                                 // buddy:throw
buddyHome(p: Point | null): void                   // buddy:home, `null` = ele saiu do widget
onAway(cb: (slot: number | null) => void): () => void    // buddy:away
onFlight(cb: (look: FlightLook) => void): () => void     // buddy:flight
flightReady(): void                                // buddy:flight-ready
// main/flight.ts
export function createFlightControl(deps: { win: BrowserWindow; watchWindows(on: boolean): void }): {
  windows(rects: Rect[]): void; crew(members: readonly CrewMember[]): void; stop(): void }
```

- [ ] **Step 1: testes de `parseGrab` e `parsePoint`** em `flight.test.ts`: válido passa; slot 6, slot 1,5, `NaN`, tamanho 0, `null` e string são recusados. Ver falhar, implementar, PASS.
- [ ] **Step 2:** em `window.ts`, separar o que as duas janelas têm em comum (opções transparentes, `preload`, carregar a página com um hash) e criar `createFlightWindow()`: `focusable: false`, `setIgnoreMouseEvents(true)`, `'screen-saver'`, hash `#flight`.
- [ ] **Step 3: `main/flight.ts`.** Agarrar cria a janela (ou reusa a que existe), liga `watchWindows` e o intervalo de 16 ms. `buddy:away` só sai depois do primeiro desenho da janelinha, para ele não piscar. Na mão, os pés ficam 24 pixels de arte abaixo do cursor. A cada quadro: `setBounds` inteiro (posição e tamanho) e `buddy:flight` só quando o desenho muda. Segundo `grab` durante um voo é ignorado. Casa = posição da janela do widget + último `buddy:home`.
- [ ] **Step 4: fim do voo** (um só caminho, `finish()`): `done`, `buddy:home` com `null`, widget escondido ou destruído, `still` ao soltar, `before-quit`. Desliga o intervalo e `watchWindows`, esconde a janelinha, manda `buddy:away` com `null` e fecha a janela 60 s depois se ninguém voar. `crew()` com o slot em `waving` chama `hurry`.
- [ ] **Step 5: `FlyingBuddy`** desenha com `animationFor` e `paintLook` (fone `off`, `NO_VIBE`), escala inteira em pixels de tela recalculada quando o `devicePixelRatio` muda, pés no centro da base da janela. `main.tsx` escolhe por `#flight`.
- [ ] **Step 6:** `npm run typecheck` e `npm test` passam.

### Task 5: Segurar e soltar no widget e na faixa
**Files:** Create `src/renderer/src/grab.ts`, `src/renderer/src/grab.test.ts`; Modify `components/Buddy.tsx`, `components/TaskbarStrip.tsx`, `components/Crew.tsx`, `App.tsx`, `styles.css`

**Produces:** `class GrabTrack { down(p: Point): void; move(p: Point): boolean; up(): 'click' | 'throw' | null }`, em que `move` devolve `true` uma vez só, ao passar de `GRAB_PX = 4`.

- [ ] **Step 1: testes do `GrabTrack`:** 3 px e soltar = `click`; 4 px = `move` devolve `true` uma vez e `up` = `throw`; `move` sem `down` = `false`; `up` repetido (`pointerup` seguido de `lostpointercapture`) = `null`. Ver falhar, implementar, PASS.
- [ ] **Step 2:** na área de clique dos dois componentes, trocar `onClick` por ponteiro com captura (`setPointerCapture`), só o botão esquerdo. `click` chama o `onPoke` de hoje; `throw` chama `throwBuddy()`. `lostpointercapture` e `pointercancel` também soltam.
- [ ] **Step 3:** enquanto o slot está em `away`: canvas invisível; a área continua na tela até soltar (senão a captura se perde), depois some e devolve o mouse. O quadro manda `buddyHome` quando os pés mudam 1 px ou mais. Desmontar manda `null`. Agarrar dormindo acorda.
- [ ] **Step 4:** cursor `grab` na área, `grabbing` ao segurar.
- [ ] **Step 5: conferir no app** (`npm run dev:mock`, com outra pasta de dados para não brigar com o app instalado) e tirar capturas: segurar, voar, cair numa janela, voltar, nos dois modos.

### Task 6: Textos, documentação e verificação final
**Files:** Modify `src/shared/i18n.ts`, `README.md`, `CLAUDE.md`

- [ ] **Step 1:** `poke` vira "Reagir ao clique e ao arremesso" / "React to clicks and throws". `pokeHint`: "Clique ou jogue um boneco pela tela: ele volta sozinho. Precisa do click-through desligado." / "Click a buddy or throw it across the screen: it walks back. Needs click-through off."
- [ ] **Step 2:** README nas duas línguas (lista dos bonecos). CLAUDE.md: seção curta do voo, os canais novos, a leitura das janelas nas restrições (só posição e tamanho, só durante o voo) e o `r`, que deixa de ser só o LED.
- [ ] **Step 3:** `npm run typecheck` e `npm test`, em partes para não atrasar o teste de desempenho do filtro.
- [ ] **Step 4: teste do usuário** nos três monitores, com a janela maximizada, solta e com escalas diferentes.

Versão e notas do release ficam para quando o usuário decidir lançar.
