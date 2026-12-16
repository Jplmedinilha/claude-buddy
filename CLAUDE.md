# Claude Buddy

Widget flutuante para Windows (Electron + React + TypeScript). Mostra o uso do plano do Claude (sessão de 5 h e semana) e tem um bonequinho em pixel art que reage aos hooks do Claude Code. O [README.md](README.md) é o manual do usuário. Este arquivo cobre o que importa para mexer no código.

## Comandos

```bash
npm install            # não há node_modules no repo; o postinstall baixa o Electron
npm run dev            # widget com recarga automática
npm run dev:mock       # BUDDY_MOCK=1: uso inventado, passa por todos os estados, liga/desliga a música
npm test               # Vitest (pega *.test.ts e *.test.mjs)
npx vitest run src/shared/sessions.test.ts   # um arquivo só
npm run typecheck      # dois projetos TS: tsconfig.node.json e tsconfig.web.json
npm run dist           # instalador NSIS + portátil em dist/ (só Windows)
```

Antes de dar uma tarefa por concluída, rode `npm run typecheck` e `npm test`.

- `.npmrc` usa `legacy-peer-deps=true` porque o npm 10.9 trava nos peers opcionais do Vitest 5. Não tire.
- O painel de debug abre com `Ctrl+Shift+D` e força qualquer estado do bonequinho ou a música.

## Arquitetura

O **main é a fonte da verdade**. O renderer só desenha o que recebe por IPC.

```
Claude Code ─hook─▶ hooks/buddy-hook.js ─POST 127.0.0.1:4747/event─▶ main (events.ts)
                                                                       │ SessionTracker → BuddyState
api.anthropic.com/api/oauth/usage ◀─a cada 90 s─ main (usage.ts)       │ UsageSnapshot
PowerShell (central de mídia do Windows) ─stdout─▶ main (media.ts)     │ MusicState
                                                                       ▼
                                              preload (window.buddy) ─▶ renderer (React + canvas)
```

| Pasta | Papel |
|---|---|
| `src/main` | Janela, bandeja, servidor de eventos, polling de uso, leitura do Spotify, integração com os hooks |
| `src/preload` | `contextBridge` que expõe `window.buddy` (tipo `BuddyApi`) |
| `src/renderer/src` | Card de uso, bonequinho (canvas), mundo onde ele anda (`world.ts`), painel de debug |
| `src/shared` | Tipos e lógica pura usados pelo main, pelo renderer e pelos testes |
| `hooks/buddy-hook.js` | O hook que o Claude Code executa |
| `scripts/hooks.mjs` | Merge idempotente no `~/.claude/settings.json`. Usado pelo npm **e** pelo main |
| `docs/superpowers/` | Specs (`specs/AAAA-MM-DD-<tema>-design.md`) e planos (`plans/AAAA-MM-DD-<tema>.md`) de cada funcionalidade |

### IPC

- Canais `buddy:*`. Do main para o renderer: `prefs`, `usage`, `state` e `music`. Do renderer para o main: `ready`, `interactive` e `drag`.
- O renderer assina os canais e chama `ready()`. Só então o main reenvia o estado atual.
- Todo `ipcMain.on` confere `e.sender === win.webContents` e valida o tipo do valor recebido.
- Para criar um canal: mude `BuddyApi` em `src/shared/types.ts`, depois o preload (`subscribe<T>`), depois o main (`send`).

### Janela e mouse

- A janela é transparente, tem tamanho fixo (`WIN` = 560×250 em `src/shared/layout.ts`) e fica sempre por cima.
- O retângulo do card vem de `cardFor(compact)`.
- Os cliques atravessam a janela, exceto sobre elementos com `{...interactive}` (`src/renderer/src/interactive.ts`).
- O arrasto é manual: o main segue o cursor. **Não use `-webkit-app-region: drag`**, porque quebra a detecção de mouse.

## Onde mexer ao adicionar algo

- **Novo estado do bonequinho:**
  1. `BUDDY_STATES` em `shared/types.ts`.
  2. O sprite em `sprites/<estado>.ts`, registrado em `ANIMATIONS` (`sprites/index.ts`).
  3. O mapeamento em `TOOL_STATES` (`shared/sessions.ts`), se vier de uma ferramenta.
  4. O ciclo do `CYCLE` em `main/mock.ts`.
  5. A tabela do README.
- **Novo evento de hook:** mude `HOOK_EVENTS` em `shared/types.ts` **e** `EVENTS` em `scripts/hooks.mjs`. As duas listas precisam ser iguais. Depois trate o evento em `SessionTracker.next`.
- **Nova preferência da bandeja:**
  1. `Settings` e `DEFAULTS` em `main/settings.ts`.
  2. `WidgetPrefs` em `shared/types.ts`, se o renderer precisar dela.
  3. A desestruturação em `sendPrefs` (`main/index.ts`).
  4. O item em `main/tray.ts`.
  5. A tabela "Bandeja" do README.
- **Mudar a API de `scripts/hooks.mjs`:** atualize `scripts/hooks.d.mts`, que dá os tipos para o main.

## Sprites

- A arte tem 32×32 pixels, escala 3× e `imageSmoothingEnabled = false`. Cada animação implementa `Animation` (`sprites/types.ts`).
- O desenho é em texto: cada caractere é uma cor da paleta de `sprites/draw.ts` e `.` é transparente. Caractere desconhecido lança erro.
- As peças do corpo ficam em `sprites/parts.ts`.
- **Todo quadro de toda animação precisa de `head(frame)`**, senão o fone pisca. O teste percorre `ANIMATIONS` inteiro. A cabeça é achada pela fita do chapéu: 6 pixels `H` numa mesma linha.
- A música é uma camada por cima de qualquer animação (fone, balanço e notinhas). Não crie versões "dançando" dos sprites.
- Sem balanço em `waving`, em `dizzy` e com movimento reduzido no Windows, exceto se "Forçar animações" estiver ligado.

## Restrições que não podem quebrar

- **Hook (`hooks/buddy-hook.js`):**
  - CommonJS e sem dependências.
  - Sempre sai com código 0 e nunca escreve em stdout, porque a saída de alguns hooks vira contexto do modelo.
  - Desiste em 500 ms.
  - Repassa só `hook_event_name`, `session_id` e `tool_name`. Nunca o `tool_input`.
  - O main embute o hook via `?raw` e copia para `%APPDATA%\claude-buddy\buddy-hook.js`.
- **Token:**
  - Relido de `~/.claude/.credentials.json` (`claudeAiOauth.accessToken`) a cada consulta.
  - O widget nunca renova, nunca loga e só envia o token para `api.anthropic.com`.
  - `fetchUsage` nunca lança exceção.
- **Servidor de eventos:**
  - Escuta só em `127.0.0.1:4747`, rota `POST /event`.
  - Recusa `Host` diferente de localhost, qualquer `Origin`, corpo que não seja JSON e corpo maior que 4 KB.
  - Porta ocupada não derruba o app.
- **Renderer:** `contextIsolation`, `sandbox` e nada de `nodeIntegration`. A CSP é injetada só no build (`electron.vite.config.ts`), porque o HMR do dev precisa de script inline.
- **Música:** só o status do Spotify (`playing`, `paused` ou `none`). Nunca ler, guardar ou mostrar o nome da música. O processo PowerShell encerra sozinho quando o app fecha (confere `BUDDY_PARENT`).
- **`~/.claude/settings.json` do usuário:**
  - O merge preserva hooks de terceiros e é idempotente.
  - Faz backup antes de gravar e grava de forma atômica.
  - JSON inválido gera erro sem tocar no arquivo.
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
- **README:** atualize quando mudar o comportamento visível (bandeja, estados, avisos). Ele é o manual do usuário.
