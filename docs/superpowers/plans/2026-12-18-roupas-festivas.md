# Roupas festivas e navegação das configurações: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** vestir os bonecos na época de seis festas, com datas editáveis, chaves para desligar e um provador, e dividir as configurações em páginas com um menu.

**Architecture:** `shared/festive.ts` diz, sem I/O, qual festa vale numa data. O `App` calcula isso no relógio de 30 s e passa em `CrewVibe.costume`. `sprites/paint.ts` desenha a roupa como camada presa à cabeça, então widget, faixa e provador usam o mesmo desenho. A tela de configurações mantém todas as páginas montadas e mostra uma por vez.

**Tech Stack:** Electron, React, TypeScript, Vitest. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-18-roupas-festivas-design.md`

## Execução

Escolhida pelo usuário em 2026-12-18: **com subagentes** (`superpowers:subagent-driven-development`).

- **Liberado em 2026-12-18**, sobre a 0.9.0 (`8b35c58`), já com o "jogar bonecos" e os tipos novos do filtro. Este plano foi ajustado a ela.
- **Um subagente novo por tarefa, em ordem, um de cada vez.** As tarefas dependem umas das outras e mexem nos mesmos arquivos (`SettingsApp.tsx`, `i18n.ts`, `App.tsx`).
- **Um revisor novo depois de cada tarefa.** A seguinte só começa com os problemas reais corrigidos. No fim, uma revisão da branch inteira.
- Cada subagente recebe a tarefa dele, "Global Constraints", "Review Focus" e o caminho da spec, e trabalha só no worktree.

## Global Constraints

- Trabalhe só no worktree `C:/1_PROJECTS/7_OTHERS/claude-widget/.claude/worktrees/roupas-festivas`, na branch `feat/roupas-festivas`. Não edite nem faça commit na pasta principal.
- **O boneco jogado pela tela (`FlyingBuddy`, `main/flight.ts`) voa sem roupa**, como já voa sem fone nem chapéu. Não passe `costume` para ele.  _(Mudou depois do teste no app: a roupa vai junto; veja a spec.)_
- **`r` (vermelho) nas roupas é exceção aprovada** à regra do `CLAUDE.md` sobre o LED da webcam: gorro, cachecol, plumas e xadrez são roupa, longe da webcam. A Task 6 registra isso lá.
- **Nunca abra o app com a pasta de usuário real.** Ao abrir, ele instala o filtro no `settings.json` de toda conta que achar em `homedir()`, apontando para a pasta de dados dele. Uma pasta temporária ali quebraria os prompts da pessoa. Para conferir telas, use só o Vite (sem Electron). Quando precisar do widget de verdade, as duas coisas juntas: `USERPROFILE` apontando para uma pasta vazia no scratchpad **e** `--user-data-dir` em outra. Antes e depois, compare o hash de `~/.claude*/settings.json` e de `%APPDATA%/claude-buddy/*.json`. O Claude Buddy instalado está aberto: não o feche, e encerre só os processos que você abriu, pelo PID.
- Rode o Vitest com a letra do drive em maiúscula (`cd C:/…`), senão todo arquivo falha.
- `FESTIVE_KINDS`, nesta ordem: `christmas`, `newYear`, `carnival`, `easter`, `junina`, `halloween`.
- A preferência fica em `Settings.festive`. Não mude `BuddyLife` nem `parseLife`.
- Padrão: `{ enabled: true, off: [], dates: {} }`. Uma festa dura no máximo 60 dias, contando o primeiro e o último.
- Páginas, nesta ordem: `general`, `widget`, `buddies`, `festive`, `workday`, `account`, `security`, `updates`.
- Comentários, textos e nomes de teste em português; identificadores em inglês. Sem ponto e vírgula, aspas simples, linhas de até ~130 colunas.
- Todo texto visível sai de `strings(lang)`, em `pt` e `en`. O painel de debug não é traduzido.

## Review Focus

1. **Mudar uma festa de época, um campo por vez** (Natal para 5 a 10/1): entre um campo e outro a festa duraria 354 dias. Não salva, mostra o erro e guarda o que foi digitado (Task 1 e Task 4).
2. **Carnaval ou Páscoa com data mudada, no ano seguinte:** a festa acompanha a Páscoa (Task 1).
3. **Aviso numa página que não está aberta:** aparece no menu (Task 3).
4. **Quem atualiza da 0.9.0 não tem `festive` salvo:** a roupa vem ligada e nenhuma outra preferência muda (Task 1 e Task 4).
5. **`settings.json` com festa desconhecida ou data quebrada:** só aquela entrada é ignorada (Task 1).

---

### Task 1: Datas e preferência (`shared/festive.ts`)

**Files:**
- Create: `src/shared/festive.ts`
- Test: `src/shared/festive.test.ts`

**Interfaces:**
- Produces:
  - `FESTIVE_KINDS` (tupla `as const`) e `type FestiveKind`
  - `type FestiveSpan = { start: string; end: string } | { start: number; end: number }`: `'MM-DD'` nas festas fixas, dias a partir do domingo de Páscoa em `carnival` e `easter`
  - `DEFAULT_SPANS: Record<FestiveKind, FestiveSpan>`
  - `interface FestivePrefs { enabled: boolean; off: FestiveKind[]; dates: Partial<Record<FestiveKind, FestiveSpan>> }` e `DEFAULT_FESTIVE: FestivePrefs`
  - `parseFestive(raw: unknown): FestivePrefs | null`
  - `festiveOn(date: Date, prefs: FestivePrefs): FestiveKind | null`
  - `festiveWindow(kind: FestiveKind, prefs: FestivePrefs, today: Date): { start: string; end: string }`: a vez atual ou a próxima, em `'AAAA-MM-DD'`
  - `spanFrom(kind: FestiveKind, start: string, end: string): FestiveSpan | null`: o que a tela digitou (`'AAAA-MM-DD'`), ou `null` se não vale

- [ ] **Step 1: escrever os testes**

```ts
const on = (y: number, m: number, d: number, h = 12, min = 0) => festiveOn(new Date(y, m - 1, d, h, min), DEFAULT_FESTIVE)

describe('festiveOn', () => {
  it.each([
    ['30/11', on(2026, 11, 30, 23, 59), null],
    ['1/12', on(2026, 12, 1, 0, 0), 'christmas'],
    ['25/12 23:59', on(2026, 12, 25, 23, 59), 'christmas'],
    ['26/12 00:00', on(2026, 12, 26, 0, 0), 'newYear'],
    ['31/12 23:59', on(2026, 12, 31, 23, 59), 'newYear'],
    ['1/1 23:59', on(2027, 1, 1, 23, 59), 'newYear'],
    ['2/1 00:00', on(2027, 1, 2, 0, 0), null],
    ['1/6', on(2027, 6, 1, 0, 0), 'junina'],
    ['30/6', on(2027, 6, 30, 23, 59), 'junina'],
    ['1/7', on(2027, 7, 1, 0, 0), null],
    ['23/10', on(2027, 10, 23, 23, 59), null],
    ['24/10', on(2027, 10, 24, 0, 0), 'halloween'],
    ['31/10', on(2027, 10, 31, 23, 59), 'halloween'],
    ['1/11', on(2027, 11, 1, 0, 0), null]
  ])('%s', (_day, got, want) => expect(got).toBe(want))

  // [ano, sexta e terça de Carnaval, domingo de Páscoa], com a Páscoa mais tardia do século em 2038.
  it.each([
    [2026, [2, 13], [2, 17], [4, 5]],
    [2027, [2, 5], [2, 9], [3, 28]],
    [2028, [2, 25], [2, 29], [4, 16]],
    [2038, [3, 5], [3, 9], [4, 25]]
  ])('Carnaval e Páscoa de %i', (y, fri, tue, sun) => {
    expect(on(y, fri[0], fri[1] - 1, 23, 59)).toBeNull()
    expect(on(y, fri[0], fri[1], 0, 0)).toBe('carnival')
    expect(on(y, tue[0], tue[1], 23, 59)).toBe('carnival')
    expect(on(y, tue[0], tue[1] + 1, 0, 0)).toBeNull()
    expect(on(y, sun[0], sun[1] - 7, 23, 59)).toBeNull()
    expect(on(y, sun[0], sun[1] - 6, 0, 0)).toBe('easter')
    expect(on(y, sun[0], sun[1], 23, 59)).toBe('easter')
    expect(on(y, sun[0], sun[1] + 1, 0, 0)).toBeNull()
  })

  it('chave geral ou festa desligada: sem roupa', () => {
    const xmas = new Date(2026, 11, 25)
    expect(festiveOn(xmas, { ...DEFAULT_FESTIVE, enabled: false })).toBeNull()
    expect(festiveOn(xmas, { ...DEFAULT_FESTIVE, off: ['christmas'] })).toBeNull()
    expect(festiveOn(xmas, { ...DEFAULT_FESTIVE, off: ['halloween'] })).toBe('christmas')
  })
})

const withDates = (dates: FestivePrefs['dates']): FestivePrefs => ({ ...DEFAULT_FESTIVE, dates })

describe('datas editadas', () => {
  it('duas festas no mesmo dia: vale a que começou por último', () => {
    const p = withDates({ christmas: { start: '12-10', end: '12-31' } })
    expect(festiveOn(new Date(2026, 11, 9), p)).toBeNull()
    expect(festiveOn(new Date(2026, 11, 20), p)).toBe('christmas')
    expect(festiveOn(new Date(2026, 11, 28), p)).toBe('newYear')
    expect(festiveOn(new Date(2026, 11, 28), { ...p, off: ['newYear'] })).toBe('christmas')
  })
  it('mostra a vez atual ou a próxima', () => {
    const at = (kind: FestiveKind, y: number, m: number, d: number) => festiveWindow(kind, DEFAULT_FESTIVE, new Date(y, m - 1, d))
    expect(at('christmas', 2026, 12, 18)).toEqual({ start: '2026-12-01', end: '2026-12-25' })
    expect(at('christmas', 2026, 12, 26)).toEqual({ start: '2027-12-01', end: '2027-12-25' })
    expect(at('newYear', 2027, 1, 1)).toEqual({ start: '2026-12-26', end: '2027-01-01' })
  })
  it('o Carnaval editado em 2027 acompanha a Páscoa em 2028', () => {
    const span = spanFrom('carnival', '2027-02-01', '2027-02-10')!
    expect(span).toEqual({ start: -55, end: -46 })
    expect(festiveWindow('carnival', withDates({ carnival: span }), new Date(2028, 0, 10))).toEqual({ start: '2028-02-21', end: '2028-03-01' })
  })
  it('29/2 vira 1/3 fora do ano bissexto', () => {
    const p = withDates({ christmas: { start: '02-29', end: '02-29' } })
    expect(festiveWindow('christmas', p, new Date(2027, 0, 1))).toEqual({ start: '2027-03-01', end: '2027-03-01' })
  })
  it('festa fixa guarda só dia e mês, e pode virar o ano', () => {
    expect(spanFrom('newYear', '2026-12-28', '2027-01-03')).toEqual({ start: '12-28', end: '01-03' })
    expect(spanFrom('junina', '2027-06-01', '2027-07-30')).toEqual({ start: '06-01', end: '07-30' })
  })
  it.each<[string, FestiveKind, string, string]>([
    ['61 dias', 'junina', '2027-06-01', '2027-07-31'],
    ['só o começo mudou de época', 'christmas', '2027-01-05', '2026-12-25'],
    ['Páscoa com o fim antes do começo', 'easter', '2027-03-28', '2027-03-22'],
    ['campo vazio', 'easter', '', '2027-03-22']
  ])('não vale: %s', (_why, kind, start, end) => expect(spanFrom(kind, start, end)).toBeNull())
})

describe('parseFestive', () => {
  it('aceita o padrão e o arquivo sem `dates`', () => {
    expect(parseFestive(DEFAULT_FESTIVE)).toEqual(DEFAULT_FESTIVE)
    expect(parseFestive({ enabled: true, off: [] })).toEqual(DEFAULT_FESTIVE)
  })
  it('ignora só o que está quebrado', () => {
    const raw = {
      enabled: true,
      off: ['easter', 'easter', 'diwali', 3],
      dates: {
        christmas: { start: '12-05', end: '12-24', extra: 1 },
        halloween: { start: '13-01', end: '10-31' }, // mês que não existe
        junina: { start: '01-01', end: '12-31' }, // mais de 60 dias
        newYear: { start: -3, end: 0 }, // formato das festas móveis
        carnival: { start: -55, end: -46 },
        easter: { start: 0, end: -6 },
        diwali: { start: '11-01', end: '11-02' }
      }
    }
    expect(parseFestive(raw)).toEqual({
      enabled: true,
      off: ['easter'],
      dates: { christmas: { start: '12-05', end: '12-24' }, carnival: { start: -55, end: -46 } }
    })
  })
  it.each([[undefined], [null], [[]], [{}], [{ enabled: 1, off: [] }], [{ enabled: true }], [{ enabled: true, off: 'easter' }]])(
    'recusa %j',
    (raw) => expect(parseFestive(raw)).toBeNull()
  )
})
```

- [ ] **Step 2:** `npx vitest run src/shared/festive.test.ts`. Esperado: FAIL, módulo inexistente.
- [ ] **Step 3: implementar.** Domingo de Páscoa pelo algoritmo gregoriano anônimo (Meeus/Jones/Butcher). Compare **números de dia** feitos com `Date.UTC(ano, mês, dia) / 864e5` a partir dos campos locais, para o horário de verão não deslocar a conta. `festiveOn` e `festiveWindow` usam a mesma conta: a festa no ano anterior, no atual e no seguinte, ficando com a primeira que ainda não acabou. No empate de começo, vale a ordem de `FESTIVE_KINDS`. Em `spanFrom`, a Páscoa de referência é a do ano do começo. Nas festas móveis, `parseFestive` aceita só inteiros de −366 a 366.
- [ ] **Step 4:** rodar de novo. Esperado: PASS.
- [ ] **Step 5:** commit `Datas das festas e preferência das roupas`.

### Task 2: As roupas e o desenho

**Files:**
- Create: `src/renderer/src/sprites/outfits.ts`, `src/renderer/src/sprites/outfits.test.ts`
- Modify: `src/renderer/src/sprites/paint.ts`, `src/renderer/src/sprites/heart.ts`, `src/renderer/src/sprites/layers.test.ts`, `src/shared/taskbar.ts:31`, `src/renderer/src/life.ts` (`CrewVibe`), `src/renderer/src/components/Buddy.tsx` e `TaskbarStrip.tsx` (objeto passado a `lookAt`), `src/renderer/src/App.tsx` (`vibe`)

**Interfaces:**
- Consumes: `FestiveKind`, `FESTIVE_KINDS`.
- Produces:
  - `OUTFITS: Record<FestiveKind, { hat: readonly string[]; up: number; body: readonly string[] }>`
  - `outfitHat(head, kind): Layer` (em `x: head.x`, `y: head.y - up`) e `outfitBody(head, kind): Layer` (em `x: head.x`, `y: head.y + 10`)
  - `heart(head, hatRows: number): Layer`, no lugar do booleano
  - `costume: FestiveKind | null` em `Vibe`, `Extras` e `CrewVibe`; `NO_VIBE.costume` é `null`

A arte, já conferida em todos os quadros (16 colunas, as mesmas do `BODY`):

```ts
christmas: { up: 3, hat: [
  '.......rrrr.....',
  '......rrrrrrr...',
  '.....rrrrrrrrr..',
  '.....rrrrrrrww..',
  '.....rrrrrrrww..',
  '....rrrrrrrr....',
  '..wwwwwwwwwwww..'
], body: [
  '...rrwwrrwwrr...',
  '....rrwwrrww....',
  '.........rr.....'
] },
newYear: { up: 5, hat: [
  '....gggggggg....',
  '....gGgggggg....',
  '....gGgggggg....',
  '....gGgggggg....',
  '....gGgggggg....',
  '....gggggggg....',
  '....ssssssss....',
  '....ssssssss....',
  '..gggggggggggg..'
], body: [
  '...ggssHHssgg...',
  '....gggwwggg....',
  '.....ggwwgg.....'
] },
carnival: { up: 6, hat: [
  '.......ee.......',
  '....u..ee..p....',
  '....uu.ee.pp....',
  '..v.uu.ee.pp.r..',
  '..vv.uueepp.rr..',
  '..vvvuueepprrr..',
  '...vvuueepprr...',
  '...vvuueepprr...',
  '...vvuueepprr...',
  '..ssrssrrssrss..'
], body: [
  '...s.p.e.u.s....',
  '....s.u.p.s.....',
  '......ess.......'
] },
easter: { up: 7, hat: [
  '....ww....ww....',
  '...wppw..wppw...',
  '...wppw..wppw...',
  '...wppw..wppw...',
  '...wppw..wppw...',
  '....wpw..wpw....',
  '....wwwwwwww....',
  '.....wwwwww.....',
  '.....wwwwww.....',
  '.....pppppp.....',
  '..wwwwwwwwwwww..'
], body: [
  '.....uu..uu.....',
  '.....uuuuuu.....',
  '.....uu..uu.....'
] },
junina: { up: 2, hat: [
  '......h..h......',
  '.....hhhhhh.....',
  '.....hhChhh.....',
  '.....hhhhhh.....',
  '.....rwrwrw.....',
  '..hhChhhhhChhh..',
  '..h..h.h..h..h..'
], body: [
  '...rurwrurwru...',
  '....wrurwrur....',
  '.....urwruw.....'
] },
halloween: { up: 7, hat: [
  '..........vv....',
  '........vvv.....',
  '.......vvv......',
  '.......vvvv.....',
  '......vvvvv.....',
  '......vvvvvv....',
  '.....vvvvvvv....',
  '.....vvvvvvv....',
  '.....kkksskk....',
  '.....kkksskk....',
  '..vvvvvvvvvvvv..'
], body: [
  '...vvv.ss.vvv...',
  '....vvv..vvv....',
  '.....vv..vv.....'
] }
```

- [ ] **Step 1: testes das peças** em `outfits.test.ts`, com `it.each(FESTIVE_KINDS)`:

```ts
const rowsOf = (kind: FestiveKind) => [...OUTFITS[kind].hat, ...OUTFITS[kind].body]
/** O pixel do chapéu na linha `r` e coluna `c` do corpo. */
const hatAt = (kind: FestiveKind, r: number, c: number) => OUTFITS[kind].hat[r + OUTFITS[kind].up]?.[c] ?? '.'

it.each(FESTIVE_KINDS)('%s: 16 colunas, dentro da aba (2 a 13) e sem a cor do corpo', (kind) => {
  for (const row of rowsOf(kind)) expect(row).toMatch(/^\.\.[^oO]{12}\.\.$/)
})
it.each(FESTIVE_KINDS)('%s: o chapéu esconde o de palha (copa e aba)', (kind) => {
  for (let r = 0; r < 3; r++) for (let c = 5; c <= 10; c++) expect(hatAt(kind, r, c)).not.toBe('.')
  for (let c = 2; c <= 13; c++) expect(hatAt(kind, 3, c)).not.toBe('.')
})
it.each(FESTIVE_KINDS)('%s: não cobre os óculos nem a boca', (kind) => {
  // O chapéu para antes da linha 6 (óculos), e o corpo começa na 10, abaixo da boca.
  expect(OUTFITS[kind].hat.length - OUTFITS[kind].up).toBeLessThanOrEqual(6)
  expect(outfitBody({ x: 0, y: 0 }, kind).y).toBe(10)
})
it.each(FESTIVE_KINDS)('%s: cabe na janela da faixa, andando em cima da pílula', (kind) => {
  // Andando, a cabeça fica 15 pixels acima do chão.
  expect(15 + OUTFITS[kind].up + 1).toBeLessThanOrEqual(ROOF_ART)
})
```

- [ ] **Step 2: testes do encaixe.** Em `layers.test.ts`, `ALL` passa a combinar também `costume: [null, ...FESTIVE_KINDS]`, para toda roupa passar por todo quadro de `ANIMATIONS`. Acrescente, em `outfits.test.ts`:

```ts
const look = (costume: FestiveKind | null) =>
  lookAt('walk', 0, { gear: null, pose: 'off' }, null, true, 0, { ...NO_VIBE, party: true, headlamp: true, costume })
const at = { x: 8, y: 18 }

it('Natal na sexta: só o gorro, sem o chapéu de festa', () => {
  expect(look('christmas').extras.party).toBe(false)
  expect(look(null).extras.party).toBe(true)
})
it('trocar de roupa redesenha', () => {
  expect(new Set([null, ...FESTIVE_KINDS].map((k) => look(k).key)).size).toBe(FESTIVE_KINDS.length + 1)
})
it('a lanterna fica por cima do chapéu, e a roupa do corpo por baixo do resto do rosto', () => {
  const { top, face } = vibeLayers(at, { ...look('halloween').extras, yawn: true })
  expect(top).toEqual([outfitHat(at, 'halloween'), headlamp(at)])
  expect(face[0]).toEqual(outfitBody(at, 'halloween'))
})
it('o coração fica uma linha acima do chapéu', () => {
  const { above } = vibeLayers(at, { ...look('easter').extras, heart: true })
  expect(above.at(-1)!.y + HEART.length).toBe(outfitHat(at, 'easter').y - 1)
})
```

- [ ] **Step 3:** `npx vitest run src/renderer/src/sprites`. Esperado: FAIL.
- [ ] **Step 4: implementar o desenho.**
  - `lookAt`: `party: vibe.party && !vibe.costume`, e `costume` entra na `key`.
  - `vibeLayers`: `outfitBody` é o primeiro de `face`, para passar por trás do que ele segura. Em `top`, a ordem é roupa, chapéu de festa, lanterna.
  - `heart`: `y = head.y - HEART.length - (hatRows ? hatRows + 1 : 2)`. `hatRows` é `up` com roupa, `PARTY_HAT.length` com o chapéu de festa e 0 sem nada.
  - `ROOF_ART` passa de 18 para 23, com o comentário citando os chapéus.
- [ ] **Step 5: ligar no widget.** `Buddy` e `TaskbarStrip` passam `costume: vibe.costume`. No `App`, `costume: festiveOn(date, DEFAULT_FESTIVE)`, que a Task 4 troca pela preferência.
- [ ] **Step 6:** `npx vitest run src/renderer src/shared/taskbar.test.ts` e `npm run typecheck`. Esperado: PASS, inclusive `strip.test.ts` e `stage.test.ts`. Se algum teste tiver o `lift` antigo como número fixo, atualize pela conta de `stripLayout`.
- [ ] **Step 7:** commit `Roupas das seis festas por cima dos bonecos`.

### Task 3: Páginas nas configurações

**Files:**
- Create: `src/renderer/src/settings/pages.ts`, `src/renderer/src/settings/pages.test.ts`
- Modify: `src/renderer/src/settings/SettingsApp.tsx`, `src/renderer/src/settings/settings.css`, `src/main/settingsWindow.ts`, `src/shared/i18n.ts`

**Interfaces:**
- Produces:
  - `PAGES` (tupla `as const`, sem `festive` até a Task 4) e `type PageId`
  - `navMarks(view: Pick<SettingsView, 'guard' | 'guardAccounts' | 'updates'>): Partial<Record<PageId, 'warn' | 'new'>>`
  - `Page({ id, current, children })` em `SettingsApp.tsx`, e o contexto `PageVisible` (booleano), que o provador lê na Task 5

- [ ] **Step 1: testes de `navMarks`** em `pages.test.ts`:
  - filtro ligado em todas as contas, com tipos, e atualização `idle`: `{}`;
  - filtro ligado e uma conta com `installed: false`: `{ security: 'warn' }`;
  - filtro ligado e `kinds: []`: `{ security: 'warn' }`;
  - filtro desligado, com conta sem ele e `kinds: []`: `{}`, porque foi escolha da pessoa;
  - atualização `ready` com `manual: false`, ou `available` com `manual: true`: `{ updates: 'new' }`. Nos outros estados, nada.
- [ ] **Step 2:** rodar (FAIL), implementar com `guardMissing`, rodar (PASS).
- [ ] **Step 3: montar as páginas.** `Page` é um `<div hidden={...}>`: todas ficam montadas, e sem busca só a atual aparece. Com busca, aparecem todas e o filtro de `Row` continua como hoje. As seções e o texto delas não mudam, exceto `LifeRows`, que ganha uma `Section` própria (`secLife`) dentro da página `buddies`.
- [ ] **Step 4: o menu.** `<nav aria-label={t.settingsNav}>` com um `<button>` por página e `aria-current="page"` na atual (nenhuma durante a busca). A marca tem texto só para leitor de tela (`navWarn`, `navNew`). Escolher uma página limpa a busca e volta a rolagem ao topo. Começa em `general`; se a primeira `SettingsView` vier com `newsHighlight`, em `updates`.
- [ ] **Step 5: CSS e janela.** Grade com o menu de ~160 px parado à esquerda e o conteúdo rolando. `settingsWindow.ts`: 760×720, mínimo 640×420. As cores saem das variáveis que já existem.

| Chave | pt | en |
|---|---|---|
| `settingsNav` | Seções das configurações | Settings sections |
| `secLife` | Rotina dos bonecos | Buddy routine |
| `navWarn` | precisa de atenção | needs attention |
| `navNew` | versão nova | new version |

- [ ] **Step 6: conferir na tela.** Sirva `src/renderer` só com o Vite (um config no scratchpad, com `root` e o plugin do React; nada de Electron) e abra `#settings` no Playwright, com um `window.buddy` falso injetado por `addInitScript`. Em 760 e em 640 px, nos dois temas e nos dois idiomas:
  - toda linha que existia antes está em alguma página, e nenhuma em duas;
  - "cochilar" na busca mostra a linha com o título da seção, e escolher uma página limpa a busca;
  - um horário inválido no expediente continua lá depois de trocar de página e voltar;
  - só com o teclado: `Tab` e `Enter` trocam de página, com foco visível, e `Ctrl+F` vai à busca;
  - conta sem o filtro: ⚠ em "Segurança" com outra página aberta;
  - sem rolagem horizontal e console sem erros.
- [ ] **Step 7:** `npm run typecheck` e `npx vitest run src/renderer/src/settings src/shared`. Esperado: PASS. Commit `Configurações em páginas, com menu`.

### Task 4: Preferência, página das festas e debug

**Files:**
- Modify: `src/shared/prefs.ts`, `src/shared/prefs.test.ts`, `src/shared/types.ts` (`WidgetPrefs`), `src/shared/i18n.ts`, `src/main/settings.ts`, `src/main/index.ts` (`sendPrefs`, `applySetting`, `settingsView`), `src/renderer/src/App.tsx`, `src/renderer/src/components/DebugPanel.tsx`, `src/renderer/src/settings/SettingsApp.tsx`, `src/renderer/src/settings/pages.ts`, `src/renderer/src/settings/settings.css`

**Interfaces:**
- Consumes: tudo da Task 1; `CrewVibe.costume`; `PAGES` e `Page` (Task 3).
- Produces: `festive: FestivePrefs` em `Settings`, `WidgetPrefs` e `SettingsView`; `{ key: 'festive'; value: FestivePrefs }` em `SettingChange`; `LifeDebug.costume: FestiveKind | null`; `FestiveSection({ view, t })`; os textos abaixo.

- [ ] **Step 1: testes em `prefs.test.ts`.** Aceita `{ key: 'festive', value: { enabled: false, off: ['easter'], dates: { christmas: { start: '12-05', end: '12-24' } } } }`. Recusa `{ key: 'festive', value: true }` e `{ key: 'festive', value: { enabled: 1, off: [] } }`. Rodar `npx vitest run src/shared/prefs.test.ts`: FAIL.
- [ ] **Step 2: main e tipos.** Ao carregar: `s.festive = parseFestive(s.festive) ?? DEFAULT_FESTIVE`. O `case 'festive'` só grava o valor e sai do `switch`, porque o `saveSettings` e o `sendPrefs` do fim já bastam. Rodar o teste: PASS.
- [ ] **Step 3: textos** em `i18n.ts`, com `festiveKinds` como objeto por `FestiveKind`:

| Chave | pt | en |
|---|---|---|
| `secFestive` | Roupas festivas | Festive outfits |
| `festive` | Vestir os bonecos nas festas | Dress the buddies up for holidays |
| `festiveHint` | Na época de cada festa, no lugar do chapéu de sexta. | During each holiday, instead of the Friday hat. |
| `festiveKinds` | Natal, Ano Novo, Carnaval, Páscoa, Festa Junina, Halloween | Christmas, New Year, Carnival, Easter, Festa Junina, Halloween |
| `festiveYearly` | Todo ano, nestes dias. | Every year, on these days. |
| `festiveMoving` | Acompanha a Páscoa: muda todo ano. | Follows Easter: changes every year. |
| `festiveStart(festa)` / `festiveEnd(festa)` | `Começo: ${festa}` / `Fim: ${festa}` | `Start: ${festa}` / `End: ${festa}` |
| `festiveError` | O fim precisa vir depois do começo, em até 60 dias. | The end has to come after the start, within 60 days. |
| `festiveReset` | Restaurar datas | Restore dates |

- [ ] **Step 4: a página.** `festive` entra em `PAGES` depois de `buddies`, com a `FestiveSection`. A chave geral é um `Toggle`. As seis festas ficam em `<fieldset className="group" disabled={!view.festive.enabled}>`, como no expediente. Cada uma é uma `Row` com dois `<input type="date" className="time">` e a chave, como a linha do almoço. Desligar uma festa a põe em `off`; ligar a tira.
- [ ] **Step 5: o rascunho das datas**, um por festa, no padrão do `WorkdaySection`:
  - os campos mostram `festiveWindow(kind, view.festive, new Date())`;
  - cada mudança passa por `spanFrom`. Se vale, manda a preferência inteira com `dates[kind]` novo. Se não, mantém o que foi digitado, marca os campos com `aria-invalid` e mostra `festiveError` embaixo, com `role="alert"`;
  - ao sair da linha com datas válidas, os campos voltam a `festiveWindow`, o que corrige o ano digitado;
  - `festiveReset` manda `dates: {}`, limpa os rascunhos e só aparece quando `dates` não está vazio ou há um rascunho inválido.
- [ ] **Step 6: `App` e debug.** `costume: lifeDebug.costume ?? festiveOn(date, prefs.festive)`, e `DEFAULT_PREFS.festive = DEFAULT_FESTIVE`. No painel, depois do humor: `roupa real` (`null`) e um botão por `FESTIVE_KINDS`, com `aria-pressed`.
- [ ] **Step 7:** `npm run typecheck` e `npx vitest run src/shared`. Esperado: PASS.
- [ ] **Step 8: conferir as datas na tela**, pelo mesmo caminho da Task 3:
  - mudar o Natal para 5 a 10/1, um campo por vez: o erro aparece no meio e some no fim, com uma só gravação;
  - digitar a data pelo teclado, número a número, sem perder o foco nem o que já foi escrito;
  - mudar o começo do Carnaval, recarregar e ver a data mantida; "Restaurar datas" volta tudo e some;
  - linha inteira visível em 640 px, sem corte nos campos.
- [ ] **Step 9: conferir a atualização da 0.9.0.** Com a pasta de dados e a de usuário falsas (veja "Global Constraints"), grave um `settings.json` sem `festive` e com `life.nap: false`, `theme: 'light'`. Abra o app: a roupa aparece ligada, o cochilo continua desligado e o tema continua claro.
- [ ] **Step 10:** commit `Roupas festivas nas configurações, com datas editáveis`.

### Task 5: O provador

**Files:**
- Create: `src/renderer/src/settings/FittingRoom.tsx`, `src/renderer/src/settings/fitting.ts`, `src/renderer/src/settings/fitting.test.ts`
- Modify: `src/renderer/src/settings/SettingsApp.tsx` (`FestiveSection`), `src/renderer/src/settings/settings.css`, `src/shared/i18n.ts`

**Interfaces:**
- Consumes: `lookAt`, `paintLook`, `NO_VIBE`, `ANIMATIONS`, `beachChair`, `pixelCanvas` (`components/Buddy.tsx`), `festiveOn`, `PageVisible`.
- Produces: `fittingFrame(anim: Pick<Animation, 'fps' | 'frameCount'>, t: number, still: boolean): number` e `FittingRoom({ kind, forceMotion, label }: { kind: FestiveKind; forceMotion: boolean; label: string })`.

- [ ] **Step 1: teste** em `fitting.test.ts`:

```ts
const anim = { fps: 4, frameCount: 6 }
it('anda no ritmo da animação e recomeça', () => {
  expect([0, 250, 1250, 1500].map((t) => fittingFrame(anim, t, false))).toEqual([0, 1, 5, 0])
})
it('com movimento reduzido, fica no primeiro quadro', () => {
  expect([0, 250, 99_999].map((t) => fittingFrame(anim, t, true))).toEqual([0, 0, 0])
})
```

- [ ] **Step 2:** rodar (FAIL), implementar `fittingFrame`, rodar (PASS).
- [ ] **Step 3: `FittingRoom`.** Um canvas por entrada de `Object.entries(ANIMATIONS)`, com `data-anim={nome}` e `pixelCanvas`. Assim, animação nova entra sozinha.
  - Um só `setInterval` de 125 ms para todos, limpo ao desmontar e desligado enquanto a página está escondida (`PageVisible`). Cada canvas só redesenha quando a `key` do `lookAt` muda.
  - `beachChair` atrás de `idle`, `grab` e `gaming`.
  - Parado quando `prefers-reduced-motion` está ligado e `forceMotion` não. Escute a mudança do `matchMedia`.
  - O contêiner é `role="img"` com `aria-label={label}`.
- [ ] **Step 4: na seção**, uma `Row` com `stack`, fora do `fieldset`, para funcionar com tudo desligado. Ela tem um `<select className="select">` com as seis festas e um botão `btn` com `aria-expanded`, que monta ou desmonta o `FittingRoom`. Começa fechado, na festa de hoje (`festiveOn` com as datas da pessoa e todas as festas ligadas) ou no Natal. CSS: `.fitting` em grade com quebra automática, sem rolagem horizontal.

| Chave | pt | en |
|---|---|---|
| `fitting` | Provador | Fitting room |
| `fittingHint` | Veja cada roupa em todas as animações, em qualquer época. | See each outfit in every animation, any time of the year. |
| `fittingOpen` / `fittingClose` | Abrir provador / Fechar provador | Open fitting room / Close fitting room |
| `fittingLabel(festa)` | `Todas as animações com a roupa de ${festa}` | `Every animation in the ${festa} outfit` |

- [ ] **Step 5:** `npm run typecheck` e `npm test`. Esperado: PASS.
- [ ] **Step 6: conferir na tela.** Pelo mesmo caminho da Task 3, confira:
  - as seis roupas, com uma captura de cada, em 760 e em 640 px de largura, nos temas claro e escuro;
  - console sem erros;
  - teclado: `Tab` chega ao seletor e ao botão;
  - a busca por "natal" e por "provador" acha as linhas;
  - com `prefers-reduced-motion`, nada se mexe, e com `forceMotion` volta a se mexer.
- [ ] **Step 7: conferir no widget**, em modo mock e com as duas pastas falsas de "Global Constraints", pelo painel de debug (`Ctrl+Shift+D`): cada roupa com música, reunião, pânico e clique. Na barra de tarefas não há painel: use a data de hoje (Natal) e confira um boneco andando em cima da pílula, sem chapéu cortado.
- [ ] **Step 8:** revisar o código da tela com `web-design-guidelines` e corrigir o que for real.
- [ ] **Step 9:** commit `Provador das roupas festivas`.

### Task 6: Documentação e versão

**Files:**
- Modify: `README.md`, `CLAUDE.md`, `package.json`, `package-lock.json`
- Create: `release-notes/0.10.0.pt.md`, `release-notes/0.10.0.en.md`

- [ ] **Step 1: README**, nas duas línguas: item "Roupas festivas" / "Festive outfits" na lista "Usar" / "Use", com as seis festas e as datas de início, as chaves, as datas editáveis e o provador. Diga também que as configurações têm um menu à esquerda.
- [ ] **Step 2: CLAUDE.md:**
  - em "Expediente e vida dos bonecos": `festive.ts`, `outfits.ts`, a precedência sobre o chapéu de sexta, o motivo de `festive` ficar fora de `life` e a ordem das camadas;
  - em "Onde mexer ao adicionar algo": **nova festa** = `FESTIVE_KINDS`, a data em `DEFAULT_SPANS`, a peça em `OUTFITS` e o nome em `festiveKinds`, nos dois idiomas;
  - em "Tela de configurações e tema": as páginas (`PAGES`), por que todas ficam montadas, `navMarks` para os avisos e a busca em todas; seção nova precisa de uma `Page`;
  - as datas: `'MM-DD'` nas fixas, dias até a Páscoa nas móveis, e só o que mudou fica em `dates`;
  - o painel de debug também força a roupa;
  - em "Sprites": `r` também aparece nas roupas festivas, a exceção à regra do LED.
- [ ] **Step 3: versão 0.10.0** (`npm version 0.10.0 --no-git-tag-version`) e as duas notas, com as festas, as datas editáveis, o provador, o menu das configurações e o chapéu que não é mais cortado em cima da pílula.
- [ ] **Step 4: verificação final** (`superpowers:verification-before-completion`): `npm run typecheck` e `npm test`, com a saída conferida.
- [ ] **Step 5:** commit `Roupas festivas (0.10.0)`. Push, tag e publicação só quando o usuário pedir.
