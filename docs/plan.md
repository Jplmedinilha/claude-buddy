# Claude Buddy Implementation Plan

> Execução: nativa, etapa por etapa; ao fim de cada etapa, rodar e mostrar como testar antes de seguir.

**Goal:** Widget flutuante para Windows que mostra o uso do plano do Claude e um bonequinho pixel art que reage aos hooks do Claude Code.

**Architecture:** Electron (main: janela, bandeja, servidor HTTP 127.0.0.1:4747, polling de uso) + React no renderer (barras + canvas do bonequinho). O main é a fonte da verdade e envia `UsageSnapshot` e `BuddyState` ao renderer por IPC tipado via preload. Lógica pura (estado por sessão, parse do uso, merge dos hooks) fica separada e testada com Vitest.

**Tech Stack:** Electron, electron-vite, React, TypeScript, Vitest, electron-builder (NSIS + portable).

**Spec:** o prompt do projeto (seções 1 a 5).

## Global Constraints
- `contextIsolation: true`, `nodeIntegration: false`, só preload/IPC.
- Servidor escuta **só** em `127.0.0.1:4747`, rota `POST /event`.
- Token relido de `%USERPROFILE%\.claude\.credentials.json` (`claudeAiOauth.accessToken`) a cada consulta; nunca renovar; nunca logar.
- Polling a cada 90 s; backoff exponencial em erro (90 s → 180 → 360 … teto 15 min).
- Cores: < 50 verde, ≤ 80 amarelo, > 80 vermelho.
- Sessão sem evento por 3 min → idle.
- Personagem original: bichinho redondo, óculos escuros, chapéu de palha. Base 32x32, escala 3x, `imageSmoothingEnabled = false`.
- `buddy-hook.js`: timeout 500 ms, sempre `exit 0`.

## Review Focus
1. `.credentials.json` ausente, corrompido ou sem o campo → estado "sem login", sem crash (teste em `usage.test.ts`).
2. Resposta da API com campos `null` ou formato novo → barras mostram "—", sem crash (teste em `usage.test.ts`).
3. Porta 4747 ocupada → app sobe mesmo assim, só sem eventos (tratado no `listen` com `on('error')`).
4. `settings.json` do Claude com hooks de terceiros → install/uninstall preserva os de terceiros e é idempotente (teste em `hooks.test.ts`).
5. Posição salva fora da tela atual (monitor desconectado) → janela volta para área visível (checagem em `window.ts`).

---

## File Structure
```
src/shared/types.ts            BuddyState, UsageSnapshot, HookEvent, BuddyApi
src/shared/sessions.ts         toolToState, SessionTracker (puro)
src/main/index.ts              ciclo de vida, single instance, wiring
src/main/settings.ts           JSON em userData (posição, lock, click-through, opacidade)
src/main/window.ts             BrowserWindow + salvar/restaurar posição
src/main/tray.ts               menu da bandeja
src/main/events.ts             servidor HTTP → SessionTracker
src/main/usage.ts              ler token, GET usage, parse, backoff
src/main/mock.ts               modo dev:mock
src/preload/index.ts           contextBridge → window.buddy
src/renderer/…                 App, UsageBars, Buddy (canvas), DebugPanel
src/renderer/src/sprites/      types.ts (Animation), palette.ts, draw.ts, <estado>.ts, index.ts
hooks/buddy-hook.js            hook do Claude Code
scripts/hooks.mjs              install | uninstall (+ lógica pura exportada)
```

## Interfaces
- `type BuddyState = 'idle'|'thinking'|'hammering'|'reading'|'typing'|'searching'|'delegating'|'carrying'|'waving'|'dizzy'`
- `interface UsageWindow { utilization: number|null; resetsAt: string|null }`
- `interface UsageSnapshot { status: 'ok'|'loading'|'no-token'|'auth'|'error'; fiveHour: UsageWindow|null; sevenDay: UsageWindow|null; updatedAt: number|null }`
- `window.buddy: { onUsage(cb): () => void; onState(cb): () => void; forceState(s: BuddyState|null): void; refresh(): void }`
- `toolToState(tool: string): BuddyState`
- `class SessionTracker { apply(e: HookEvent, now: number): void; current(now: number): BuddyState }`
- `interface Animation { fps: number; frameCount: number; draw(ctx: CanvasRenderingContext2D, frame: number): void }`
- `parseUsage(json: unknown): Pick<UsageSnapshot,'fiveHour'|'sevenDay'>`, `usageColor(pct: number): 'green'|'yellow'|'red'`, `formatReset(iso: string, now: number): string`
- `mergeHooks(settings: object, command: string): object`, `removeHooks(settings: object, command: string): object`

## Revisão de 2026-12-16
Ver `docs/superpowers/specs/2026-12-16-card-tema-claude-design.md`. Mudanças: janela 560×250 com card 360×104 no tema do Claude; bonequinho anda em volta do card; barra laranja/vermelha (> 80%) no lugar de verde/amarelo/vermelho; `window.buddy` ganha `setInteractive(v)` e `drag(active)`; `forceState` vira estado local do renderer (painel de debug); mock de uso adiantado para a etapa 2 (`npm run dev:mock`).

## Tasks
1. **Scaffold + janela + bandeja.** package.json, electron-vite, tsconfigs, `settings.ts`, `window.ts`, `tray.ts`, single instance. Check: `npm run typecheck`, `npm run dev` abre o card arrastável; menu da bandeja funciona; posição persiste.
2. **Sprites: idle + hammering.** `Animation`, helper `fromMatrices`, paleta, `Buddy.tsx`. Check: `npm run dev`, Ctrl+Shift+D alterna idle/hammering.
3. **Eventos.** `sessions.ts` + `sessions.test.ts` (mapeamento de ferramentas, sessão mais recente vence, 3 min → idle, `thinking` só antes da 1ª ferramenta). `events.ts`, `buddy-hook.js`, `scripts/hooks.mjs` + `hooks.test.ts` (idempotente, preserva terceiros, backup). Check: `npm test`; `curl` em `/event` muda o bonequinho.
4. **Uso.** `usage.ts` + `usage.test.ts` (parse com null, cores 49/50/80/81, formatReset, credenciais ausentes/corrompidas). `UsageBars.tsx`, aviso de desatualizado (> 2 polls sem sucesso). Check: `npm test`; `npm run dev` mostra barras reais.
5. **Demais animações + transições + dev:mock.** 8 estados restantes, `standUp`/`sitDown`, `mock.ts`. Check: `npm run dev:mock` cicla todos os estados.
6. **Empacotamento + README.** electron-builder (nsis + portable), `fromSpritesheet` documentado. Check: `npm run dist` gera os .exe.

## Etapa 3: decisões (2026-12-16)
- Vence a sessão **ativa** (não idle) com o evento mais recente: um `Stop` numa sessão não esconde outra que ainda trabalha. Sem sessão ativa → idle.
- `PostToolUse` mantém a animação da última ferramenta (sem piscar entre ferramentas). `PowerShell` conta como `Bash` (digitando).
- O hook repassa só `hook_event_name`, `session_id` e `tool_name` (o `tool_input` pode trazer arquivos inteiros) e nunca escreve na saída (em `UserPromptSubmit` ela viraria contexto do modelo).
- O servidor recusa Host diferente de 127.0.0.1/localhost (DNS rebinding), pedidos com `Origin` (páginas da web), Content-Type que não seja JSON e corpo > 4 KB.
- `hooks:install` identifica os nossos hooks pelo nome `buddy-hook.js`: reinstalar troca o caminho antigo se o projeto mudou de pasta. Comando com barras normais (`node "C:/…/buddy-hook.js"`), timeout 5 s.
- Os estados sem arte (pensando, lendo, digitando…) ainda usam o martelo até a etapa 5.

## Etapa 4: decisões (2026-12-16)
- Resposta real conferida: `five_hour`/`seven_day` com `utilization` e `resets_at`; o resto é ignorado.
- Backoff (90 s → 180 → 360 … 15 min, ou `Retry-After` se maior) só em erro de rede/servidor. Sem token e 401 seguem a cada 90 s: o arquivo é relido em cada consulta e o card volta sozinho quando o Claude Code renova o login.
- Erro mantém os últimos dados. Sem dados, a mensagem ocupa o card; com dados antigos, vira nota laranja no canto ("Login expirado · atualizado às 14:32"); no erro de rede, a nota só aparece depois de 2 consultas falhando.
- Consulta de novo ao voltar da suspensão (`powerMonitor` `resume`). "Atualizar agora" consulta na hora e reinicia o relógio.

## Etapa 5: decisões (2026-12-16)
- Estados novos, um arquivo cada em `sprites/`: pensando (balão com reticências), lendo (livro), digitando (notebook), procurando (binóculo), delegando (apito), carregando (caixa), avisando (placa "EI!") e tonto (estrelas). Todos de pé, com `originX` comum: trocar de estado não faz o bonequinho pular.
- Transições: `standUp` (2 quadros) toca parado antes de sair da cadeira; sentar já faz parte do `grab` (ele senta, pega a cerveja no cooler e abre).
- O ponto de trabalho fica em cima do card, perto da cadeira (`CARD.x + 230`). Da cadeira até lá leva no máximo 2,5 s (teste em `world.test.ts`), porque o Claude troca de ferramenta rápido.
- A cerveja fica na cadeira quando ele sai para trabalhar.
- `dev:mock` passa por todos os estados (teste em `mock.test.ts`), 6 s em cada um e 8 s no idle.

## Etapa 6: decisões (2026-12-16)
- `npm run dist` gera em `dist/` o instalador NSIS (por usuário, pasta escolhível) e o portátil. Sem assinatura de código: o SmartScreen avisa na primeira vez.
- O app instala os hooks sozinho (item "Integração com o Claude Code" na bandeja), sem precisar do repositório. O hook é copiado para a pasta de dados do app (`%APPDATA%\claude-buddy`), porque o portátil roda de uma pasta temporária que muda a cada execução. Ao abrir, o app atualiza essa cópia se ela estiver velha.
- O hook continua rodando com o `node` do PATH. Sem Node.js, o app avisa e não instala.
- "Iniciar com o Windows" no portátil aponta para o exe original (`PORTABLE_EXECUTABLE_FILE`).
- React virou devDependency: o Vite já o embute, e o pacote não leva `node_modules`.
- Ícone (`build/icon.png`) gerado a partir do sprite de andar.

## Música: decisões (2026-12-16)
- Design em `docs/superpowers/specs/2026-12-16-musica-spotify-design.md`, plano em `docs/superpowers/plans/2026-12-16-musica-spotify.md`.
- Leitura pela central de mídia do Windows (WinRT, via PowerShell de vida longa), filtrada pelo Spotify. Sem login nem API web; nunca lê o nome da música. O PowerShell reage aos eventos da central de mídia, sem consulta periódica, e sai sozinho se o app morrer (evento `Exited` do PID do pai) e é reiniciado com espera crescente (5 s → 60 s) se cair.
- Camada por cima das animações: fone, balanço (120 bpm, 1 px) e notinhas posicionados pela cabeça, achada pela fita do chapéu (`Animation.head`). Animação nova já ganha fone sem trabalho extra; um teste garante cabeça em todos os quadros.
- O main decide `{ playing, headphones }` (fone fica 5 s depois da pausa); o renderer anima pôr/tirar (fone descendo/subindo, 250 ms por quadro). Abrir o app com música já tocando não anima o fone.
- Sem balanço nem notinhas em `waving` e `dizzy`, nem com movimento reduzido sem "Forçar animações".

## Compacto e esconder: decisões (2026-12-16)
- Design em `docs/superpowers/specs/2026-12-16-compacto-esconder-design.md`, plano em `docs/superpowers/plans/2026-12-16-compacto-esconder.md`.
- Dois itens novos na bandeja, salvos nas configurações e enviados ao renderer junto com as outras preferências: "Modo compacto" e "Esconder boneco".
- A janela não muda de tamanho. O card compacto (200×44) fica no mesmo canto inferior esquerdo do normal (360×104), via `cardFor(compact)` em `src/shared/layout.ts`.
- O mundo do boneco (chão, cadeira, ponto de trabalho, caminho) recebe o card como parâmetro. Ao trocar de modo, o boneco aparece direto no lugar novo, sem andar até lá.
- No compacto somem títulos, reset, porcentagem e "Agora: …". O texto completo vai para o tooltip e o `aria-label` de cada barra (`usageDetail`). O aviso de dados antigos vira um ponto laranja com tooltip.
- "Esconder boneco" tira boneco, cadeira e cooler e desliga a leitura de música, que não teria quem reagir.

## Vários bonecos: decisões (2026-12-16)
- Design em `docs/superpowers/specs/2026-12-16-varios-bonecos-design.md`, plano em `docs/superpowers/plans/2026-12-16-varios-bonecos.md`.
- Um boneco por sessão, até 3 (`MAX_BUDDIES`). Com mais sessões, aparecem as que mandaram eventos por último. O slot fixa a cor (três tons de laranja em `TINTS`).
- Um boneco vai embora no `SessionEnd` ou depois de 30 min sem eventos. Os 3 min sem eventos só o mandam descansar.
- O main decide quem aparece (`SessionTracker.crew`). O renderer decide onde cada um fica (`stage.ts`, lógica pura com tempo e sorteio injetados).
- Cenas a dois: ajudar no notebook, segurar a bancada, tapinha no tonto, brinde, toca-aqui. Eles também trocam de lugar de vez em quando. Podem passar um pelo outro andando, mas nunca param um em cima do outro: um teste de sorteio confere isso nos dois cards.
- O terceiro descansa sentado na beirada do card. O canto esquerdo do card fica livre para a webcam da reunião.

## Reunião: decisões (2026-12-16)
- Design em `docs/superpowers/specs/2026-12-16-reuniao-teams-design.md`, plano em `docs/superpowers/plans/2026-12-16-reuniao-teams.md`.
- A leitura usa o registro de privacidade do Windows (`ConsentStore\microphone|webcam\MSTeams_8wekyb3d8bbwe`): `LastUsedTimeStop` = 0 quer dizer "aberto". Ela roda no mesmo PowerShell da música, que acorda a cada 1 s quando a reunião está ligada. Quando o registro diz "em uso", o script confere o processo `ms-teams`.
- Em reunião = microfone ou câmera abertos. Entrar é na hora, e sair só acontece depois de 5 s. A câmera não tem tolerância.
- `overlayFor` decide a camada: reunião (headset), música (fone) ou nada. Nunca as duas. Numa troca, o acessório que sai sobe antes de o outro descer.
- A luz "no ar" é HTML/CSS no card e aparece também no compacto e com o boneco escondido. A webcam é um objeto de cenário no canto reservado (`LEFT_RESERVE`) e cai e quica ao chegar. A haste do headset passa por trás dos objetos que o boneco segura.

## Contas: decisões (2026-12-16)
- Design em `docs/superpowers/specs/2026-12-16-contas-claude-design.md`, plano em `docs/superpowers/plans/2026-12-16-contas-claude.md`.
- Conta = pasta de configuração com `.credentials.json`: `~/.claude`, `~/.claude-*` e as adicionadas pela bandeja (`extraAccounts`). O nome é o nome da pasta.
- Uma ativa por vez, salva em `account`. Começa pela `.claude`. Se a pasta salva some, segue a primeira disponível sem apagar a preferência.
- Cada `settings.json` recebe o hook com a própria pasta no comando, e o hook a manda em `config_dir`. O main filtra os eventos pela conta ativa. Hook antigo, sem a pasta, conta como `.claude` e deixa o item da integração desmarcado até reinstalar.
- O nome da conta viaja no `UsageSnapshot`, junto com os números da mesma consulta. Só aparece com mais de uma conta.
- O menu da bandeja é montado a cada clique direito (`popUpContextMenu`), para a lista de contas e o estado da integração estarem sempre atuais.

## Barra de tarefas: decisões (2026-12-16)
- Design em `docs/superpowers/specs/2026-12-16-modo-barra-de-tarefas-design.md`, plano em `docs/superpowers/plans/2026-12-16-modo-barra-de-tarefas.md`.
- O Windows 11 não tem deskbands, e `SetParent` no `Shell_TrayWnd` é frágil. A faixa é uma janela transparente sempre por cima, do tamanho da barra de tarefas do monitor principal, que volta para cima dela a cada 500 ms.
- Em tela cheia a faixa some: o PowerShell da música e da reunião pergunta `SHQueryUserNotificationState` a cada 1 s, só com o modo ligado.
- A pixel art usa a maior escala inteira em pixels de tela que cabe na altura da barra. Os bonecos não andam: cada um fica no seu lugar, com a animação do estado. O parado fica na cadeira de praia.
- Sem posição salva, a faixa fica colada ao ícone do app na bandeja. A posição salva é a borda direita, para a pílula não pular quando os bonecos somem. O Windows não diz onde acabam os ícones dos apps: numa barra cheia, o usuário arrasta.
