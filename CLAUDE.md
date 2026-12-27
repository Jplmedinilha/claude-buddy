# Claude Buddy

Widget flutuante para Windows (Electron + React + TypeScript). Mostra o uso do plano do Claude (sessão de 5 h e semana) e tem bonequinhos em pixel art, um por sessão (até 3), que reagem aos hooks do Claude Code. O [README.md](README.md) é o manual curto do usuário (inglês primeiro, depois português). Este arquivo cobre o que importa para mexer no código.

## Comandos

```bash
npm install            # não há node_modules no repo; o postinstall baixa o Electron
npm run dev            # widget com recarga automática
npm run dev:mock       # BUDDY_MOCK=1: uso inventado (sobe até o pânico e reseta), até 3 sessões passando por todos os estados,
                       # liga/desliga a música e a reunião, expediente ligado com o relógio a 1 h por minuto
npm test               # Vitest (pega *.test.ts e *.test.mjs)
npx vitest run src/shared/sessions.test.ts   # um arquivo só
npm run typecheck      # dois projetos TS: tsconfig.node.json e tsconfig.web.json
npm run dist           # instalador NSIS + portátil em dist/ (só Windows, sem publicar)
```

Para lançar uma versão: escreva `release-notes/X.Y.Z.en.md` e `.pt.md`, suba o `version` do `package.json`, faça commit, `git tag vX.Y.Z` e `git push --tags`. O workflow `.github/workflows/release.yml` confere que a tag bate com o `package.json`, roda typecheck e testes e cria o release como **rascunho**. Ele só chega aos usuários quando alguém publica o rascunho à mão.

Antes de dar uma tarefa por concluída, rode `npm run typecheck` e `npm test`.

- `.npmrc` usa `legacy-peer-deps=true` porque o npm 10.9 trava nos peers opcionais do Vitest 5. Não tire.
- Rode o Vitest com a letra do drive em maiúscula (`D:\Projects\…`). Com o diretório atual em `d:` minúsculo (comum no Git Bash e no VS Code), o worker carrega o Vitest por `file:///d:/` e o teste por `file:///D:/`. O Node trata os dois como módulos diferentes e todo arquivo falha com `Cannot read properties of undefined (reading 'config')`. No Git Bash, `cd D:/Projects/claude-buddy` resolve.
- O painel de debug abre com `Ctrl+Shift+D` (só no modo normal: na faixa da barra de tarefas não cabe). Força o estado do primeiro bonequinho, a quantidade de bonecos, a música e a reunião (com e sem câmera), e dispara cada cena a dois na hora. Também dispara cada show de fogos e o reset da sessão, força horário, dia da semana e humor do uso, faz o primeiro boneco dormir ou alongar, veste a roupa de qualquer festa (ou volta à da época) e abre as novidades.

## Arquitetura

O **main é a fonte da verdade**. O renderer só desenha o que recebe por IPC.

```
Claude Code ─hook─▶ hooks/buddy-hook.js ─POST 127.0.0.1:4747/event─▶ main (events.ts)
                                                                       │ SessionTracker → CrewMember[]
api.anthropic.com/api/oauth/usage ◀─2 a 5 min─── main (usage.ts)       │ UsageSnapshot
PowerShell (mídia, registro, tela cheia, janelas) ─▶ main (media.ts)   │ MusicState, MeetingState (+ esconde a faixa)
                                                                       ▼
                                              preload (window.buddy) ─▶ renderer (React + canvas)
```

| Pasta | Papel |
|---|---|
| `src/main` | Janela, bandeja, servidor de eventos, polling de uso, leitura do Spotify e do Teams, integração com os hooks |
| `src/preload` | `contextBridge` que expõe `window.buddy` (tipo `BuddyApi`) |
| `src/renderer/src` | Card de uso, bonequinhos (canvas), palco (`stage.ts`), mundo onde eles andam (`world.ts`), webcam da reunião, painel de debug. `settings/` é a tela de configurações |
| `src/shared` | Tipos e lógica pura usados pelo main, pelo renderer e pelos testes |
| `hooks/buddy-hook.js` | O hook que o Claude Code executa |
| `hooks/buddy-guard.js` | O filtro de dados pessoais: hook `UserPromptSubmit` síncrono que barra o prompt |
| `scripts/hooks.mjs` | Merge idempotente no `settings.json` de uma conta (`install` ou `uninstall`, com a pasta opcional). Usado pelo npm **e** pelo main |
| `docs/superpowers/` | Specs (`specs/AAAA-MM-DD-<tema>-design.md`) e planos (`plans/AAAA-MM-DD-<tema>.md`) de cada funcionalidade |

### IPC

- Canais `buddy:*`. Do main para o renderer: `prefs` (inclusive a altura da barra e o `roof` no modo barra de tarefas), `usage`, `crew`, `music`, `meeting`, `integration` (falta ligar o hook em alguma conta) e `away` (`{ slot, out }`: um boneco saiu do lugar ou voltou). Do renderer para o main: `ready`, `interactive`, `interactive-always`, `drag` e `setup` (abre a janela de ativação da integração), mais `grab`, `throw` e `home` (o boneco jogado; os três levam o `slot`). A janelinha do voo recebe `flight` (o desenho) e manda `flight-ready`.
- Da tela de configurações: `settings-ready`, `set` (uma `SettingChange`), `settings-action` e `check-updates` (`invoke`, devolve o texto do resultado). Do main para ela: `settings` (um `SettingsView` inteiro a cada mudança).
- O renderer assina os canais e chama `ready()`. Só então o main reenvia o estado atual.
- Todo `ipcMain.on` confere quem mandou (`e.sender === win.webContents` no widget, `fromSettings(e)` na tela) e valida o valor recebido. A tela passa tudo por `parseSetting` (`shared/prefs.ts`).
- Para criar um canal: mude `BuddyApi` em `src/shared/types.ts`, depois o preload (`subscribe<T>`), depois o main (`send`).

### Janela e mouse

- A janela é transparente e fica sempre por cima. No modo normal, tem 600×250 (`WIN` em `src/shared/layout.ts`) e cresce para a direita com mais de 3 bonecos (`winFor(maxBuddies)`). No modo barra de tarefas, é a faixa (veja abaixo).
- `main/placement.ts` põe a janela no lugar de cada modo e faz o arrasto (`dragTo`/`drop`, chamados por `mouse.ts`).
- O retângulo do card vem de `cardFor(compact)`.
- Os cliques atravessam a janela, exceto sobre elementos com `{...interactive}` (`src/renderer/src/interactive.ts`). No modo click-through, nem eles.
- Só o aviso da integração (`SetupWarning`) usa `{...alwaysInteractive}`, que vale até no click-through. É uma flag separada no main, porque o aviso fica dentro do card. Quem usa desliga a flag ao desmontar, senão a janela fica segurando o mouse.
- O arrasto é manual: o main segue o cursor. **Não use `-webkit-app-region: drag`**, porque quebra a detecção de mouse.

### Modo barra de tarefas

- Uma janela própria, do tamanho da barra de tarefas do monitor escolhido, posicionada em cima dela. Nada de `SetParent` no `Shell_TrayWnd` nem de código nativo.
- **Monitor da faixa:** `taskbarDisplay` guarda o `id` do monitor (o Electron dá um por monitor), escolhido na tela de configurações quando há mais de um. Sem escolha, ou com o escolhido desconectado, vale o principal (`chooseDisplay`), sem apagar a escolha. Trocar de monitor apaga o `taskbarRight`, porque ele é medido a partir da ponta da barra do outro monitor. A escala do monitor vai ao renderer em `WidgetPrefs.taskbar.scale`, porque o `devicePixelRatio` chega atrasado ao trocar para um monitor de outra escala.
- As contas ficam em `shared/taskbar.ts` (puro, testado):
  - a barra é a faixa da tela fora da `workArea` (`findTaskbar`);
  - a escala da pixel art é inteira em pixels de tela (`stripLayout`);
  - há `perSide` lugares de cada lado da pílula, o máximo de bonecos; com a barra embaixo, a janela sobe `lift` DIP acima dela, para os bonecos andarem em cima da pílula (`ROOF_ART`). Com a barra no alto da tela (`top`), não sobe;
  - a posição salva é a borda direita da pílula (`taskbarRight`), para ela ficar parada quando os bonecos somem;
  - sem posição salva, a faixa fica colada ao ícone do app na bandeja (`tray.getBounds()`, que dá a setinha dos escondidos).
- O renderer recebe `WidgetPrefs.taskbar = { height, roof }` e desenha `TaskbarStrip` no lugar do card e do palco.
- Quem decide onde cada boneco da faixa fica é `strip.ts` (`StripStage`, lógica pura, tempo e sorteio injetados). Os lugares de cada lado ficam juntos a partir da pílula. De vez em quando um passeia: em cima da pílula, sentado na beirada dela, troca de lado ou de lugar. O lugar novo é reservado na saída, e o passeio sempre termina nele. `StripBuddy` pede `stage.pose(slot, t)` a cada quadro. Parado, fica na cadeira de praia.
- O desenho de um quadro (corpo, fone, headset, dança) fica em `sprites/paint.ts`, usado pelo `Buddy` e pela faixa.
- Clicar na barra de tarefas a traz para a frente: `placement.ts` chama `moveTop()` a cada 500 ms, só nesse modo.
- Em tela cheia a faixa some (`setFullscreen`): o PowerShell manda `fullscreen 0|1`, só com o modo ligado.

### Placa "EI!" (pergunta esperando resposta)

- `AskUserQuestion`/`ExitPlanMode` no `PreToolUse` e os `Notification` de pergunta (`ASKING_NOTIFICATIONS`:
  `permission_prompt`, `elicitation_dialog`…) põem a sessão em `waving` com `asking`. Assim ela não descansa depois de
  `IDLE_AFTER_MS`, só sai com o próximo evento da sessão e vai embora só depois de `ASKING_GONE_AFTER_MS` (12 h). Também
  não cede o boneco a uma sessão nova.
- O `PostToolUse` depois da resposta volta a `thinking`, e não à última animação (que seria a placa).
- **Eventos fora de ordem:** os hooks são `async` e o `node` leva até mais de 10 s para abrir com antivírus, então o
  aviso de permissão pode chegar depois do `PostToolUse` e do `Stop`. Pergunta que chega até `LATE_EVENT_MS` (15 s)
  depois de tudo resolvido é velha e é ignorada (`late`): o aviso de ferramenta, sem nenhuma aberta (`openTools`,
  `settledAt`); o `AskUserQuestion`, depois do `Stop` (`stoppedAt`).
- O `idle_prompt` (60 s depois de o Claude terminar, nunca com pergunta aberta) e o `Notification` sem tipo (Claude Code
  antigo) acenam e descansam como qualquer estado, e baixam a placa que ficou de pé porque um evento se perdeu. Os tipos
  informativos (`auth_success`, `agent_completed`…) não mexem no boneco.
- O Claude Code não avisa quando o usuário cancela a pergunta com `Esc`: a placa fica até o próximo prompt.

### Vários bonecos

- O main decide **quem** aparece: `SessionTracker.crew()` devolve um `CrewMember` (`slot` + estado) por sessão, até o máximo das configurações (`setMax`, de 1 a `BUDDY_LIMIT` = 6, padrão 3). O slot fixa a cor (`TINTS`, uma por slot) enquanto a sessão existir.
- **Mais de 3 bonecos:** cada um a mais ganha uma cadeira (`chair3` a `chair5`, com outro cooler entre a 3 e a 4) e um ponto de trabalho no chão, à direita do card (`placesFor(card, maxBuddies)`). As cadeiras extras aparecem pela contagem e sempre que alguém senta nelas (`Stage.chairs()`).
- O renderer decide **onde** cada um fica: `stage.ts` é lógica pura (tempo e sorteio injetados). Ele dá a cada boneco um ponto de trabalho ou um lugar de descanso e escolhe as cenas a dois (ajudar, segurar, tapinha, brinde, toca-aqui) e as trocas de lugar. Cenas precisam de dois. Trocar de lugar, não: sozinho, ele alterna entre a cadeira e a beirada do card. Cada `Buddy` só anda até o `Goal` que recebe e avisa quando chega.
- **Nunca um em cima do outro:** o teste de sorteio em `stage.test.ts` roda centenas de sequências nos dois cards, de 3 a 6 bonecos, e confere que o corpo de um não encosta em nada do outro. Desenho novo mais largo que os de hoje pode quebrar esse teste: reveja o `PITCH` em `world.ts`.
- O canto esquerdo da borda de cima do card (`LEFT_RESERVE`) fica livre para a webcam da reunião (`webcamSpot`): ninguém para nem faz cena ali. `webcam.test.ts` confere que ela cabe ali em todas as escalas de tela.

### Música e reunião

- O mesmo processo PowerShell (`main/media.ts`) lê música, reunião, tela cheia e, a pedido, as janelas. O main passa o que ler em `BUDDY_MUSIC`, `BUDDY_MEETING`, `BUDDY_FULLSCREEN` e `BUDDY_WINDOWS`, e `applyWatcher` reinicia o processo quando um deles muda. Linhas: `playing`, `paused` ou `none` para a música, `meeting <mic> <cam>` para a reunião e `fullscreen <0|1>` para a tela cheia.
- **Janelas, só a pedido:** `BUDDY_WINDOWS` vale quando um boneco pode ser jogado: "Reagir ao clique" ligado, click-through desligado e bonecos à mostra. Sozinho, ele não lê nada: o processo abre a entrada padrão e espera. A leitura começa quando o main escreve `windows 1` ali e para com `windows 0`, que também apaga a última lista.
- **A resposta:** lendo, o processo varre as janelas a cada 200 ms e escreve `windows l,t,r,b …` (pixels de tela, da frente para trás) só quando muda. `windows 1` zera o último valor, para a primeira resposta sempre sair. A linha `windows` sem retângulos quer dizer nenhuma janela útil: não deu para ler, ou não há nenhuma.
- O script não usa `Add-Type` (chamaria o `csc.exe` a cada início): delegates com `System.Linq.Expressions` e P/Invoke com `DefinePInvokeMethod`. Ele vai como argumento, então não pode ter aspas duplas.
- As regras ficam em `shared/music.ts` e `shared/meeting.ts`: tolerância de 5 s para tirar o fone e para sair da reunião. Entrar na reunião é imediato, e a câmera não tem tolerância.
- **Uma camada só:** `overlayFor(music, meeting)` decide entre headset (reunião), fone (música) e nada. A reunião vence. Nunca desenhe as duas camadas juntas.

### Versões novas

- As regras puras ficam em `shared/update.ts`: o estado (`idle`, `checking`, `available`, `downloading`, `ready`, `error`), os itens da bandeja e a resposta do "Procurar agora". Os timers e o `autoUpdater` ficam em `main/updater.ts`, com o I/O injetado (`createUpdater({ updater, mode, timers, … })`).
- O modo é decidido uma vez ao abrir (`updateMode`): `auto` (instalado na pasta do usuário), `portable` ou `protected` (pasta sem escrita). Os dois últimos nunca baixam: só avisam e abrem a página do release.
- Só existe no app empacotado. No `dev:mock`, um updater falso (`mockUpdater`) passa por procurar → baixar → pronto.
- `electron-updater` fica em `devDependencies`. O Vite o embute em `out/main`, e o `electron-builder.yml` não empacota `node_modules`. Em `dependencies`, o app instalado quebraria com "Cannot find module".
- Os nomes dos arquivos não têm versão (`Claude-Buddy-setup.exe`): o link `releases/latest/download/…` e o badge do README dependem disso.
- Os itens da bandeja falam de "versão", nunca de "atualizar": "Atualizar agora" é a consulta do uso.

### Contas do Claude Code

- Cada pasta de configuração (`~/.claude`, `~/.claude-*` com `.credentials.json`, mais as de `extraAccounts`) é uma conta. As regras puras ficam em `shared/accounts.ts`, e a leitura do disco em `main/accounts.ts`.
- **Uma conta ativa por vez.** Trocar para o poller, manda `loading` e cria outro, e zera o `SessionTracker`. O poller descarta a resposta que chega depois do `stop()`.
- **Memória por conta (`PollMemory`, em `main/usage.ts`):** o último snapshot, as falhas, a próxima consulta e a pausa do 429. Voltar a uma conta mostra os números dela na hora e não consulta antes da hora combinada. O endpoint de uso responde 429 depois de poucas consultas seguidas (`retry-after` de minutos): sem essa memória, trocar de conta várias vezes deixava o widget em "Sem conexão". O 429 vira o status `limited` ("Muitas consultas"), e o "Atualizar agora" respeita a pausa.
- **Ritmo das consultas (`createUsagePoller`):** a cada 2 min (`POLL_MS`) com evento do Claude Code nos últimos 10 min,
  5 min (`IDLE_POLL_MS`) parado. Cada evento da conta ativa chama `nudge()`, que adianta a próxima consulta (15 s depois
  do evento), nunca para antes de `POLL_MS` depois da última, da pausa do 429 ou da espera de um erro. O 429 espera o
  `retry-after` como veio (`limitedMs`). Um vigia (`check()`, a cada 60 s e ao voltar da suspensão ou do bloqueio da tela)
  consulta se a consulta combinada atrasou. O `poll` usa `try/finally`: exceção nenhuma para o ciclo. O card só diz
  "Desatualizado" com números de mais de 10 min (`STALE_AFTER_MS`).
- **Token recusado (401):** comum ao ligar o computador, porque o token venceu com ele desligado. O poller guarda o token
  recusado (`rejectedToken`, só em memória), relê o arquivo de login a cada 30 s (`TOKEN_CHECK_MS`) e só consulta quando o
  token mudar, no "Atualizar agora" ou depois de 15 min. Insistir com o token vencido acabava em 429.
- **Memória em disco (`main/usageCache.ts`):** os números, a hora deles e o fim da pausa do 429 de cada conta ficam em
  `%APPDATA%\claude-buddy\usage-cache.json`, nunca o token. Ao abrir, voltam como `loading` ou `limited`, nunca `ok` (não
  disparam alerta nem a festa do reset). Janela que já resetou perde o número.
- **O nome vai grudado nos números:** `UsageSnapshot.account` sai do mesmo `onSnapshot` do poller daquela conta, então o card nunca mostra os números de uma conta com o nome de outra. Com uma conta só, o campo não vai.
- **Filtro por conta:** cada `settings.json` recebe o comando do hook com a pasta da conta (`node "<hook>" "<pasta>"`), e o hook a repassa em `config_dir`. O main ignora eventos de outra conta (`isFromAccount`). Evento sem `config_dir` (hook antigo) conta como `~/.claude`. Caminhos comparam com `sameDir`: sem diferença de maiúsculas, `\` igual a `/`, sem barra no fim.
- **Bandeja montada a cada abertura** (`popUpContextMenu` no clique direito): a lista de contas e o estado da integração sempre atuais. A integração só conta como instalada numa conta se o comando leva a pasta dela (`commandDir`).
- O main procura contas a cada 30 s e a cada abertura do menu. Conta que aparece com a integração ligada em todas as outras ganha o hook. A pasta salva que sumiu não apaga a preferência.

### Filtro de dados pessoais

- Specs: `docs/superpowers/specs/2026-12-17-filtro-dados-pessoais-design.md` e
  `docs/superpowers/specs/2026-12-18-filtro-dados-sensiveis-design.md` (0.8.0: sensíveis, mascarar, "eu revisei").
- **Tudo no hook:** `hooks/buddy-guard.js` detecta sozinho, sem rede e sem o app aberto. Achou: stderr com o tipo (nunca o
  valor), a versão mascarada e o código de revisão, `POST /event` com `PromptBlocked` e código 2. O widget só anima.
  `find(text, kinds, { mode, now })` devolve os trechos (`{ kind, start, end }`); `detect` só os tipos.
- **Três grupos de tipos** (`GUARD_GROUPS`): pessoais com formato e segredos (regra + conferência, como o CPF), sensíveis
  da LGPD e crianças (léxico + contexto). Tudo passa por uma `Scan` por texto, que calcula sob demanda e uma vez só o
  texto normalizado (`normalize`: sem acento, minúsculo, **mesmo tamanho**), as palavras (`tokens`, separa `camelCase` e
  `snake_case`), os pares chave-valor e as âncoras de pessoa.
- **Detector com formato novo:** uma função em `FORMATTED` (use `scan(re, texto, conferência, grupo)`), o tipo em `KINDS`,
  `GUARD_KINDS`, `GUARD_GROUPS`, `NAMES` e nos textos (`guardKinds`, `guardKindHints`). Regra com prefixo começa só no
  início de uma palavra (lookbehind) e tem tamanho limitado; acrescente o caso ruim dela ao teste de desempenho (que mede
  tempo de CPU). Segredos de teste vão montados aos pedaços (`join`), senão o scanner do GitHub barra o push.
- **Léxico (`LEXICON`):** por tipo, `strong` (basta), `weak` (precisa de uma palavra de `context` da categoria a até 12
  palavras), `^SIGLA` (só em maiúsculas) e `predicates` (se "é", "tem", "sou" contam como pessoa). Tudo normalizado. No
  modo `context` (padrão), o termo precisa de uma âncora a até 12 palavras: identificador achado (CPF, RG, e-mail,
  telefone, nome, nascimento, mesmo com o tipo desligado), substantivo de pessoa (`PERSON_NOUNS`) ou predicação até 3
  palavras antes. No `strict`, o forte basta. **Termo novo:** rode o corpus (`hooks/fixtures/guard-corpus/`, sintético):
  ≥ 95% dos positivos e nenhum negativo no modo `context`; e o teste que passa o próprio `src/` pelo filtro.
- **Chave e valor (`KEY_KINDS`):** campo sensível com valor (`"religiao": "x"`, `Religião: católica`, coluna de CSV com
  linha de dados) conta sozinho, nos dois modos. Esquema (`religiao: string`, `VARCHAR`), referência (`p.religiao`) e
  rótulo (`religion: 'Religião'`, `isLabel`) não contam. Tabela precisa de duas colunas com nome no cabeçalho.
- **Mascarar:** `redactAll` troca cada trecho por `[KIND-n]` (o mesmo valor sem formatação, o mesmo número; sobreposto
  vira o maior) e repassa até não sobrar nada. O filtro apaga os marcadores antes de procurar (`MARKER_RE`): nem termo, nem
  âncora. A versão vai para a área de transferência por PowerShell (`copyRedacted`, `-EncodedCommand`, texto em Base64
  pela entrada), com os formatos que a tiram do histórico e da nuvem. Desiste em `COPY_TIMEOUT_MS` (5 s: o PowerShell
  leva ~3 s com antivírus); `SAFETY_MS` (6 s) fica longe dos 10 s do Claude Code, que deixariam o prompt passar.
- **"Eu revisei":** `reviewCode` = 4 caracteres do HMAC-SHA256 (com o `salt`) dos trechos (tipo e valor sem formatação,
  únicos, em ordem). `#revisado-XXXX`/`#reviewed-XXXX` no começo libera só aqueles dados: sai com 0 e anota
  `{ at, kinds, action: 'reviewed' }`, sem animar. Nunca libera `secret` (`UNREVIEWABLE`). Sem `salt` ou com `review`
  desligado, não há código. O `salt` (16 bytes) fica em `buddy-guard.json`: `guardSalt` reaproveita o gravado.
- **Arquivos sensíveis (`files`):** com ele ligado, `mergeGuard(…, files)` registra também um `PreToolUse` com o matcher
  `GUARD_TOOLS` (`Read|Grep`). O hook confere só o caminho (`file_path`, `path`, `glob`) contra `isSecretFile`; nunca abre o
  arquivo. Barrar sai com 2 e o stderr vai para o Claude (só o nome do arquivo). Desligado, o `PreToolUse` nem é
  registrado: cada leitura esperaria o `node` abrir à toa. Mudar `files` regrava o `settings.json` das contas.
- **Tipos novos para quem já salvou:** `Settings.guardSeen` guarda os tipos que a tela já mostrava; ao carregar,
  `withNewKinds` põe os que surgiram depois como no padrão (`DEFAULT_GUARD.kinds`: ligados, menos `name`). Arquivo sem
  `guardSeen` = os da 0.6.x, `LEGACY_GUARD_KINDS`.
- **Na dúvida, bloqueia:** entrada estranha ou erro saem com 2. Só o timeout do Claude Code (10 s) deixa o prompt passar.
- **Padrão:** ligado, com todos os tipos menos `name`, modo `context`, `redact` e `review` ligados (`DEFAULT_GUARD`,
  `DEFAULT_KINDS` no hook). Na abertura, `ensureGuardIn` só instala se o `node` estiver no PATH. A tela recebe a situação
  conta por conta (`guardAccounts`) e avisa em destaque a conta sem o filtro e o filtro sem tipo nenhum.
- **Testar um texto:** `buddy:guard-test` (`invoke`, até `GUARD_TEST_MAX`) roda o `detect` e o `decide` do próprio hook no
  main (`detectWithHook`: o `?raw` num contexto `vm` isolado, com `require` falso que só entrega o `crypto`; o `main()` do
  hook não roda) e devolve um `GuardTestResult` (tipos achados, versão mascarada e código). Assim a tela nunca diverge do
  hook. O texto não é guardado nem logado.
- **Contador:** a cada bloqueio, o hook anota `{ at, kinds }` em `buddy-guard-log.jsonl`, ao lado dele (nunca o texto).
  O main lê com `readGuardBlocks` (`readBlocks` em `shared/guard.ts`): conta os últimos 7 dias (as liberações à parte, em
  `reviewed`) e apaga o que passou de 30. `PromptBlocked` da conta ativa faz o main mandar a tela de novo (`pushSettings`).
- **Tentar de novo:** a ação `retryGuard` instala de novo nas contas que faltam, com a mesma caixa de erro de ligar.
- **Os tipos ligados, o idioma, `files`, `mode`, `copy` (o `redact` da tela), `review` e `salt`** ficam em
  `%APPDATA%\claude-buddy\buddy-guard.json` (`writeGuardConfig`), lido a cada prompt. Mudar um deles não regrava o
  `settings.json` das contas.
- **Registro à parte da integração:** `mergeGuard`/`removeGuard`/`guardCommands` em `scripts/hooks.mjs` reconhecem
  `buddy-guard.js`; os do `buddy-hook.js` não mexem nele. **Nunca** ponha `async` no filtro: o Claude Code precisa esperar.
- A lista de tipos existe no hook (`KINDS`) e em `shared/guard.ts` (`GUARD_KINDS`). `integration.test.ts` confere que são
  iguais.
- `PromptBlocked` é o `GUARD_EVENT` (`shared/types.ts`), fora de `HOOK_EVENTS`/`EVENTS`. Vira `shredding` por `SHRED_MS`.
  Um `UserPromptSubmit` da mesma sessão até `BLOCK_RACE_MS` depois é o do `buddy-hook.js` chegando atrasado: ignorado.

### Bonecos jogados pela tela

- **Quem faz o quê:** `shared/flight.ts` é a simulação pura (voo, queda, tonto, volta a pé; tempo injetado). `main/flight.ts` a avança a cada 16 ms e move uma janelinha transparente (`createFlightWindow`) que desenha o boneco. `renderer/grab.ts` trata o mouse (clique ou arremesso, `GRAB_PX`) e esconde o boneco do widget. O palco (`stage.ts`) **não sabe do voo**: para ele o boneco continua no lugar.
- **Um voo por boneco:** cada slot tem o próprio `createFlyer`, com simulação, intervalo e janelinha, então dá para jogar um com outro ainda voltando. O mesmo boneco só pode ser agarrado de novo depois de voltar. A leitura das janelas é uma só: liga no primeiro voo e desliga no último, e quem é jogado no meio começa com os telhados já lidos (`sky.roofs`), porque o PowerShell só responde quando algo muda.
- **Um fim só:** todo voo acaba em `finish`; `finishAll` acaba com todos. Alguns exemplos: chegou em casa, solto com movimento reduzido, `home` nulo, widget escondido, página recarregada ou caída, monitor que mudou, tela bloqueada (o soltar não chegaria), janelinha fechada e o app fechando (`stop`). Ele para o intervalo, desliga a leitura se for o último no ar e manda `away` com `out: false`. Caminho novo de saída chama `finish`, não repete a limpeza. O boneco que some do widget (sessão encerrada, menos bonecos) avisa com `home` nulo.
- **`flight-ready` e `away`:** a janelinha manda `flight-ready` ao assinar o canal (o main marca `loaded`) e depois a cada desenho novo que chega à tela. Destes, o main só age no primeiro depois do `grab` (`toss.away`): manda `away` com `out: true`, e o widget esconde o boneco. Antes disso, ele sumiria por uns quadros. O `out: false` vem em **todo** fim, até sem a saída antes, porque o renderer guarda por conta própria quem foi agarrado (`carried`) e só ele solta isso.
- **`setBounds` a cada quadro:** entre monitores de escalas diferentes o Windows recalcula o tamanho da janelinha, então posição e tamanho vão juntos sempre.
- **Janelas em DIP:** o PowerShell devolve pixels de tela. `screenToDipRect` vai no retângulo **inteiro**, pela escala de um monitor só: converter canto a canto erra quando o canto de baixo de uma janela maximizada já cai no monitor vizinho.
- **Sem leitura, sem telhado:** a leitura liga no primeiro `grab` e desliga no último `finish`. Se ela não vier (PowerShell caído), ele cai até a barra de tarefas.

### Expediente e vida dos bonecos

- **Regras puras em `shared/`:** `workday.ts` (horário, fases, marcos dos fogos, hora extra, textos da barra), `life.ts` (`BuddyLife`, `restAnim`, sexta-feira, lanterna), `mood.ts` (suor, pânico, reset da sessão) e `clock.ts` (o relógio acelerado do mock e os deslocamentos do debug). As preferências `workday` e `life` são objetos inteiros validados por `parseWorkday`/`parseLife`.
- **Leveza:** nada de `requestAnimationFrame` contínuo novo (os fogos só existem durante um show) nem timer mais rápido que o relógio de 30 s do `App`. Os marcos usam um `setTimeout` exato para o próximo; o cochilo, um por boneco parado. Sem `shadowBlur`, `filter` ou `globalCompositeOperation`.
- **O palco só pede `idle` e `perched`.** O videogame antes da hora da cerveja é troca do desenho (`restAnim` no `Buddy` e no `StripBuddy`), não do palco.
- **`celebrate(level, now)`** nos dois palcos (`Stage` e `StripStage`): cada um comemora onde está, pela tabela de `cheers` (parado o show inteiro, trabalhando só 3 s fora do `finale`, `waving`/`dizzy` nunca). Cancela as cenas e bloqueia as novas enquanto dura. O mesmo `celebrate` serve ao reset da sessão.
- **Alongamento:** decidido no palco, na passagem para parado depois de 1 h ativo (`STRETCH_AFTER_MS`). Um evento cancela.
- **Camadas da vida** (`Vibe` em `sprites/paint.ts`): olhos fechados, olheiras, bocejo, suor, chapéu de festa, lanterna, "z" e coração. Ficam no `look.key` (o cache do desenho continua valendo) e são posicionadas por `head(frame)`. `layers.test.ts` confere que cabem em 32×32 em todo quadro de `ANIMATIONS`.
- **Roupas festivas:** `shared/festive.ts` (puro, sem relógio nem I/O) diz qual festa vale numa data (`festiveOn`); `sprites/outfits.ts` (`OUTFITS`) tem o chapéu (`hat`, sobe `up` linhas) e a peça do peito (`body`) de cada uma. O `App` calcula `festiveOn` no relógio de 30 s e passa em `CrewVibe.costume`; `Buddy` e `TaskbarStrip` o repassam a `Vibe.costume`.
  - **Preferência própria (`Settings.festive`), fora de `life`:** tem datas e chaves por festa, e `parseLife` e o `BuddyLife` ficam como estão. Padrão `{ enabled: true, off: [], dates: {} }`: quem atualiza da 0.9.0 passa a ver a roupa, sem mudar mais nada.
  - **Festas** (`FESTIVE_KINDS`, na ordem do desempate): Natal (1/12 a 25/12), Ano Novo (26/12 a 1/1), Carnaval (sexta a terça), Páscoa (segunda a domingo), Junina (1/6 a 30/6) e Halloween (24/10 a 31/10). Duas no mesmo dia: vale a que começou por último. Uma festa dura no máximo 60 dias (`MAX_DAYS`).
  - **Datas:** `'MM-DD'` nas fixas (fim antes do começo vira o ano); nas móveis (`carnival`, `easter`), dias a partir do domingo de Páscoa, para acompanhar o calendário de cada ano, também com a data mudada. `DEFAULT_SPANS` é o padrão, e `dates` guarda só o que a pessoa mudou: data igual à padrão tira a festa de `dates` (`pendingFestive`). `parseFestive` ignora só a festa desconhecida ou a data quebrada, o resto fica.
  - **Precedência:** com roupa, o chapéu de sexta não aparece (`party && !costume` em `lookAt`); sem festa, vale o de sexta.
  - **Ordem das camadas** (`vibeLayers`): a roupa do peito vai em `face`, antes das olheiras, e passa por trás do que ele segura (`covered`); o chapéu da festa vai em `top`, antes do chapéu de sexta, da lanterna e do que fica acima (`above`: "z" e coração). O coração sobe `OUTFITS[kind].up` + 1 linha. `ROOF_ART` (`shared/taskbar.ts`) é 23 para o chapéu mais alto (sobe 7) não ser cortado em cima da pílula, contando o balanço da música (+1: `walk` não está em `NO_GROOVE`).
  - **O boneco jogado (`FlyingBuddy`) leva a roupa**, e só ela: voa sem fone nem chapéu de sexta. A roupa vai no `Grab.costume` (a que ele vestia ao ser agarrado, validada em `parseGrab`) e o main a repassa em `FlightLook.costume`.
  - **Provador** (`settings/FittingRoom.tsx`): desenha todas as entradas de `ANIMATIONS` com a roupa escolhida, em qualquer época, então animação nova aparece nele sozinha. Tem **um** timer de 125 ms (`TICK_MS`) para todos os quadros, que só roda com ele aberto **e** a página visível (`PageVisible`): é a exceção à regra do timer mais rápido que 30 s. Cada canvas só redesenha quando o `look.key` muda.
- **Fogos:** `fireworks.ts` é a simulação pura (teto de partículas por show, testado); `components/Fireworks.tsx` monta só durante o show. Nunca no modo barra de tarefas, em reunião ou com movimento reduzido.
- **Notas da versão:** `release-notes/<versão>.<en|pt>.md`, markdown simples (`## `, `- `, `**negrito**`). O teste `src/main/releaseNotes.test.ts` exige as duas da versão do `package.json`, e o `release.yml` as usa no texto do release. O app as embute (`import.meta.glob`) e mostra na tela de configurações, sem rede.

## Onde mexer ao adicionar algo

- **Nova animação que não vem do Claude Code** (comemorar, alongar, videogame): em `MOVES` (`LIFE_MOVES` em `sprites/index.ts`), não em `BUDDY_STATES`. Se ele pula ou se mexe sozinho, entra em `NO_GROOVE` (`sprites/music.ts`). Se ela acontece num lugar de descanso, una os `bounds` em `SEATED_BOUNDS`/`PERCH_BOUNDS` (`stage.ts`).
- **Novo estado do bonequinho:**
  1. `BUDDY_STATES` em `shared/types.ts`.
  2. O sprite em `sprites/<estado>.ts`, registrado em `ANIMATIONS` (`sprites/index.ts`).
  3. O mapeamento em `TOOL_STATES` (`shared/sessions.ts`), se vier de uma ferramenta.
  4. O ciclo do `CYCLE` em `main/mock.ts`.
- **Novo evento de hook:** mude `HOOK_EVENTS` em `shared/types.ts` **e** `EVENTS` em `scripts/hooks.mjs`. As duas listas precisam ser iguais. Depois trate o evento em `SessionTracker.next`.
- **Nova preferência** (o valor de quem nunca mexeu vai em `DEFAULTS`; cada mudança grava o objeto inteiro, então mudar um padrão não muda quem já tem o arquivo):
  1. `Settings`, `DEFAULTS` e a validação ao carregar em `main/settings.ts`.
  2. A chave em `SettingChange`, `parseSetting` e `SettingsView` (`shared/prefs.ts`), com teste em `prefs.test.ts`.
  3. O `case` em `applySetting` e o campo em `settingsView` (`main/index.ts`). A bandeja e a tela usam o mesmo `applySetting`.
  4. `WidgetPrefs` em `shared/types.ts` e a desestruturação em `sendPrefs`, se o widget precisar dela.
  5. O controle em `settings/SettingsApp.tsx` (e na bandeja, só se for um atalho que se usa toda hora), com o texto nos dois idiomas em `shared/i18n.ts`.
  6. A lista "Use" / "Usar" do README.
- **Mudar a API de `scripts/hooks.mjs`:** atualize `scripts/hooks.d.mts`, que dá os tipos para o main.
- **Nova festa:** o nome em `FESTIVE_KINDS` (a posição é o desempate), a data em `DEFAULT_SPANS` (fixa `'MM-DD'` ou, nas que seguem a Páscoa, dias a partir dela, e então inclua em `isMoving`), a peça em `OUTFITS` (linhas de 16 colunas, `r` liberado) e o nome em `festiveKinds`, nos dois idiomas. O provador e o debug pegam sozinhos; `layers.test.ts` confere que a roupa cabe em 32×32 em todo quadro.

## Idiomas

- Português (`pt`) e inglês (`en`). Todo texto que o usuário vê (bandeja, caixas de diálogo, card, faixa, tooltips) sai de `strings(lang)` em `shared/i18n.ts`. O tipo `Strings` vem do dicionário `pt`, então o `en` não compila faltando chave, e `i18n.test.ts` confere que nenhum texto ficou vazio.
- O main decide o idioma: `settings.lang`, ou o do Windows (`langFor`) enquanto ninguém escolheu (na tela ou no menu "Idioma / Language"). Ele vai ao renderer em `WidgetPrefs.lang`.
- As funções puras que geram texto (`format.ts`, `updateItems`, `checkMessage`) recebem `lang` no fim, com `'pt'` de padrão.
- As bandeirinhas são desenhadas em `shared/flags.ts` (o Windows não mostra emoji de bandeira); `main/flags.ts` as passa para o menu, e a tela as desenha num canvas.

## Tela de configurações e tema

- `main/settingsWindow.ts` abre uma janela comum (com moldura) que carrega o mesmo renderer em `#settings` (`main.tsx` escolhe `SettingsApp` ou `App`). Mesmo preload, `sandbox` e CSP do widget. Uma só por vez: abrir de novo foca a que existe.
- Abre por **Configurações…** na bandeja ou com clique duplo no ícone. A bandeja ficou só com os atalhos (travar, click-through, modos, esconder, idioma) e as ações de versão (instalar ou baixar).
- **Páginas e menu:** `PAGES` (`settings/pages.ts`) lista as páginas na ordem do menu (`general`, `widget`, `buddies`, `festive`, `workday`, `account`, `security`, `updates`); cada uma é um `<Page id=…>` em `SettingsApp.tsx`, então seção nova precisa de uma `Page`. **Todas ficam montadas**, só com `hidden`: o que foi digitado e o resultado do "Procurar agora" não se perdem ao trocar de página. `PageVisible` diz a cada uma se está à mostra (o provador para o timer). Com a busca, todas aparecem e as linhas se filtram. `navMarks` (puro, testado) põe o ⚠ da Segurança (conta sem filtro ou nenhum tipo marcado) e o ponto das Versões (há o que instalar ou baixar) no menu, para o aviso aparecer com outra página aberta.
- **Linha de controle escrita à mão com a classe `srow` quebra a busca:** o CSS decide o que mostrar por "tem um `.srow`". Use `Row`/`Toggle`; para um botão que não é resultado de busca, use `.actions`.
- **Datas das festas só gravam ao sair da linha** (`onBlur` da linha) **ou ao fechar a tela** (`pagehide`), nunca a cada tecla: o campo de data do Chromium já entrega uma data completa depois do primeiro dígito do dia, e gravar ali guardaria uma data que a pessoa não escolheu. Enquanto isso o rascunho fica no estado da tela (a exceção ao "a tela não guarda estado"), e `pendingFestive` (`shared/festive.ts`) decide o que gravar: nada se o rascunho é incompleto, inválido ou já vale. Rascunho inválido mostra o erro e fica nos campos.
- **Busca** (`Ctrl+F`, `Esc` limpa): `matchesSearch` (`shared/search.ts`, sem acento e sem maiúscula) contra o nome e a
  explicação de cada `Row`. A linha que não bate nem é desenhada; o título da seção que bate mostra a seção inteira. O CSS
  (`settings--searching`, com `:has`) esconde as seções vazias e os avisos soltos. Linha nova só entra na busca se usar `Row`
  (ou `Toggle`).
- A tela não guarda estado: mostra o `SettingsView` que o main manda (`pushSettings`) e pede cada mudança por `set`. O main manda de novo depois de qualquer mudança, inclusive as da bandeja, das contas e do updater (`onChange`).
- **Tema:** `system` (padrão), `dark` ou `light`. O main resolve `system` com `nativeTheme` e manda o tema resolvido em `WidgetPrefs.theme`. O CSS troca as variáveis em `:root[data-theme='light']`; a tela tem as dela em `settings/settings.css`.
- **Alerta de uso:** `alertAt` (70, 80 ou 90%) decide quando a barra fica vermelha (`AlertLevel`, um contexto do React) e quando a notificação opcional (`notify`) avisa. A regra de avisar uma vez por cruzamento fica em `shared/alerts.ts`; abrir o app já acima não avisa.
- O painel de debug e os logs não são traduzidos.

## Sprites

- A arte tem 32×32 pixels, escala 3× e `imageSmoothingEnabled = false`. Cada animação implementa `Animation` (`sprites/types.ts`).
- O desenho é em texto: cada caractere é uma cor da paleta de `sprites/draw.ts` e `.` é transparente. Caractere desconhecido lança erro.
- As peças do corpo ficam em `sprites/parts.ts`.
- **Todo quadro de toda animação precisa de `head(frame)`**, senão o fone pisca. O teste percorre `ANIMATIONS` inteiro. A cabeça é achada pela fita do chapéu: 6 pixels `H` numa mesma linha.
- `o` e `O` são o corpo: mudam de tom em cada boneco (`TINTS` em `draw.ts`). Não use essas cores em objetos.
- As cenas a dois (`sprites/scenes.ts`) olham para a direita; o boneco da direita usa o mesmo desenho espelhado. A distância entre os dois fica em `SCENE_GAP` (`stage.ts`), e o desenho é feito para ela.
- A música é uma camada por cima de qualquer animação (fone, balanço e notinhas). Não crie versões "dançando" dos sprites.
- O headset da reunião também é uma camada (`sprites/headset.ts`). A haste do microfone passa por trás do que não é corpo (`Animation.covers`), então objeto novo na frente do rosto não precisa de ajuste. `headset.test.ts` confere todo quadro de `ANIMATIONS`: o headset cabe em 32×32, o microfone fica no rosto ou atrás de um objeto, e pelo menos um pixel da haste aparece.
- `r` (vermelho) é o LED da webcam e também o rosto do boneco bravo (`sprites/angry.ts`, só no voo e na volta). Não use em objeto novo, para não parecer o LED. Exceção aprovada: as roupas festivas (`sprites/outfits.ts`) usam `r` (gorro, cachecol, plumas, xadrez), longe da webcam.
- Sem balanço em `waving`, em `dizzy` e com movimento reduzido no Windows, exceto se "Forçar animações" estiver ligado.

## Restrições que não podem quebrar

- **Hook (`hooks/buddy-hook.js`):**
  - CommonJS e sem dependências.
  - Sempre sai com código 0 e nunca escreve em stdout, porque a saída de alguns hooks vira contexto do modelo.
  - Desiste em 500 ms.
  - Registrado com `async: true` (`mergeHooks`): o Claude Code não espera por ele. Em máquina com antivírus corporativo, só
    abrir o `node` leva mais de 1 s, e o hook síncrono atrasava cada ferramenta (às vezes estourava o `timeout`). Hook
    antigo, sem o `async`, é atualizado ao abrir o app e quando aparece uma conta (`upgradeEverywhere`), sem mudar o comando.
  - Repassa só `hook_event_name`, `session_id`, `tool_name`, `notification_type` e `config_dir` (o argumento do comando, a
    pasta da conta). Nunca o `tool_input` nem o `message` do `Notification`.
  - O main embute o hook via `?raw` e copia para `%APPDATA%\claude-buddy\buddy-hook.js`.
- **Filtro (`hooks/buddy-guard.js`):**
  - CommonJS e sem dependências, como o outro hook. Nunca escreve em stdout.
  - O prompt nunca é gravado, logado nem enviado; ao widget vão só o evento, a sessão e a pasta da conta.
  - A única cópia é a versão mascarada, na área de transferência, fora do histórico e da nuvem.
  - A mensagem diz a categoria, nunca o valor nem o termo achado.
  - Léxico e prenomes embutidos: o hook continua um arquivo só.
  - No `PreToolUse`, lê só o caminho do `tool_input`, nunca o conteúdo do arquivo.
  - O registro (`buddy-guard-log.jsonl`) leva só a hora, os tipos e a ação.
  - Regras sem backtracking catastrófico: há teste de 1 MB em menos de 1 s de CPU, com todos os tipos e nos dois modos.
- **Token:**
  - Relido de `<pasta da conta ativa>/.credentials.json` (`claudeAiOauth.accessToken`) a cada consulta. Só o da conta ativa.
  - O widget nunca renova, nunca loga e só envia o token para `api.anthropic.com`.
  - `fetchUsage` nunca lança exceção.
  - A consulta usa a rede do Chromium, que confia nos certificados do Windows. **Não volte ao `fetch` do Node:** ele falha (`SELF_SIGNED_CERT_IN_CHAIN`) em rede que inspeciona o TLS (foi o "Sem conexão" da 0.7.1). Nunca desligue a verificação do TLS.
  - `createRoutedFetch` começa pela saída direta (`session.fetch` numa partição com `setProxy({ mode: 'direct' })`) e, se ela não chegar à Anthropic, vai pelo proxy do Windows (`net.fetch`). Fica no caminho que funcionou. Um 200 com `text/html` é a página de bloqueio do proxy e conta como falha de rede (`página HTML`), para trocar de caminho.
  - O motivo da falha (`UsageSnapshot.failure`: código do Chromium ou `HTTP <status>`, proxy primeiro) aparece no card, para o suporte. Nunca o token nem o corpo.
- **Servidor de eventos:**
  - Escuta só em `127.0.0.1:4747`, rota `POST /event`.
  - Recusa `Host` diferente de localhost, qualquer `Origin`, corpo que não seja JSON e corpo maior que 4 KB.
  - Porta ocupada não derruba o app.
- **Renderer:** `contextIsolation`, `sandbox` e nada de `nodeIntegration`. A CSP é injetada só no build (`electron.vite.config.ts`), porque o HMR do dev precisa de script inline.
- **Música:** só o status do Spotify (`playing`, `paused` ou `none`). Nunca ler, guardar ou mostrar o nome da música. O processo PowerShell encerra sozinho quando o app fecha (confere `BUDDY_PARENT`).
- **Reunião:** só se o Teams está com o microfone ou a câmera abertos (`LastUsedTimeStart` e `LastUsedTimeStop` no `ConsentStore` do registro, que viram `0` ou `1`). Nunca ler, guardar ou mostrar o nome da reunião, os participantes, o áudio ou o vídeo. Um processo PowerShell só para música, reunião, tela cheia e janelas.
- **Janelas:** só posição e tamanho (`DwmGetWindowAttribute`, sem a sombra). Nunca título, programa ou conteúdo; nada guardado nem logado. Só enquanto um boneco está fora do lugar (`windows 1` no primeiro `grab`, `windows 0` no último `finish`).
- **Tela cheia:** só o sim/não do `SHQueryUserNotificationState` (estados 2 a 4), e só com o modo barra de tarefas ligado. Nunca qual app.
- **`settings.json` de cada conta do usuário:**
  - O merge preserva hooks de terceiros e é idempotente.
  - Uma conta com JSON inválido não impede as outras: a falha aparece num aviso.
  - Faz backup antes de gravar e grava de forma atômica.
  - JSON inválido gera erro sem tocar no arquivo.
- **Versões novas:**
  - O updater só fala com o GitHub (`github.com` e os servidores de arquivos dele, `*.githubusercontent.com`) e não manda token nem dado nenhum.
  - Com "Procurar novas versões" desligado, não consulta nada sozinho. Só o "Procurar versão nova agora" consulta.
  - Instala só quando o usuário clica ou quando o app fecha. Falha de rede vira estado `error` e um `console.warn`, nunca uma caixa de diálogo não pedida.
  - O instalador é `oneClick` e `perMachine: false`: sempre em `%LOCALAPPDATA%\Programs`, sem pedir administrador. Não volte o `allowToChangeInstallationDirectory`, porque em `Program Files` cada atualização pediria administrador.
- **Falhas:** sem token, JSON corrompido, campo nulo ou formato novo da API viram estado de "sem dados" na tela. Nunca crash.

## Convenções

- **Idioma:**
  - Comentários, textos da interface, mensagens de erro, docs e nomes de teste em português do Brasil.
  - Identificadores em inglês.
  - Os comentários explicam o porquê, não o quê.
- **Estilo:**
  - Sem ponto e vírgula, aspas simples, 2 espaços e linhas de até ~130 colunas.
  - Retorno explícito em funções do main (`(): void =>`).
  - JSDoc `/** */` nas exportações.
- **Testabilidade:**
  - Lógica pura fica separada do I/O.
  - O I/O é injetado: `createUsagePoller({ readToken, fetchUsage })`, `fetchUsage(token, fetchImpl)` e `checkRequest` sem abrir porta.
  - Teste novo vai ao lado do arquivo (`x.test.ts`).
- **`src/shared`** compila nos dois tsconfigs. Nada de DOM nem de `node:*` ali.
- **Logs:** só `console.warn/error` com prefixo (`[buddy]`, `[settings]`…). Nunca logue token, corpo de evento nem nome de música.
- **README:** curto e direto, em inglês e em português. Atualize as duas partes quando mudar algo que o usuário vê na bandeja, na instalação ou nas atualizações.
