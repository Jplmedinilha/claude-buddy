# Contas do Claude Code: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** escolher na bandeja qual conta do Claude Code o widget acompanha (uso no card e bonecos), com troca instantânea e o hook instalado em todas as contas.

**Architecture:** o main procura as contas (`~/.claude`, `~/.claude-*` e as pastas adicionadas), guarda a ativa e lê o token dela. Cada `settings.json` recebe um comando do hook com a pasta da conta, e o hook a repassa em `config_dir`. O main ignora eventos de outras contas. O nome da conta vai junto com os números, no `UsageSnapshot`.

**Tech Stack:** Electron 45 (`dialog`, `Tray.popUpContextMenu`), TypeScript 7, Vitest 5, Node (hook em CommonJS).

**Spec:** `docs/superpowers/specs/2026-12-16-contas-claude-design.md`

## Global Constraints
- Uma conta ativa por vez. A troca nunca mostra números de uma conta com o nome de outra.
- O token é relido de `<pasta>/.credentials.json` a cada consulta, nunca é renovado nem logado, e só vai para `api.anthropic.com`.
- Hook: CommonJS, sem dependências, sai com 0, não escreve nada, desiste em 500 ms. Repassa só `hook_event_name`, `session_id`, `tool_name` e `config_dir`.
- Merge do `settings.json`: preserva hooks de terceiros, é idempotente, faz backup e grava de forma atômica.
- Caminhos comparados sem diferenciar maiúsculas, com `\` igual a `/` e sem a barra final.

## Review Focus
- Uma resposta da API da conta antiga chega depois da troca: precisa ser descartada.
- Um evento sem `config_dir` (hook antigo) conta como `~/.claude`.
- A pasta ativa sumiu: o widget passa para a primeira conta disponível, sem crash.
- Instalar e remover em várias contas não toca nos hooks de terceiros de nenhuma.
- O menu da bandeja é montado a cada abertura: estado da integração e lista de contas sempre atuais.

---

### Task 1: Regras puras das contas (shared)
**Files:** Create `src/shared/accounts.ts`, `src/shared/accounts.test.ts`
**Produces:** `interface Account { dir: string; label: string }`; `isAccountName(name: string): boolean`; `normalizeDir(dir: string): string`; `sameDir(a: string, b: string): boolean`; `accountLabel(dir: string): string`; `sortAccounts(found: Account[], extra: Account[]): Account[]`; `chooseAccount(accounts: Account[], saved: string | undefined, defaultDir: string): Account | null`; `isFromAccount(configDir: string | undefined, active: string, defaultDir: string): boolean`.
- [ ] Testes:
  - Nomes: `.claude` e `.claude-my` sim; `.claudeX`, `claude`, `.claude-` não.
  - Caminhos: `C:\Users\A\.claude\` é igual a `c:/users/a/.claude`.
  - Ordem: `.claude` primeiro, depois as outras pastas do home em ordem alfabética, depois as adicionadas, sem repetir.
  - Escolha: vale a salva, se existir; senão a padrão; senão a primeira; e `null` sem contas.
  - Eventos: um evento sem pasta conta como a padrão.

### Task 2: Hook e evento
**Files:** Modify `hooks/buddy-hook.js`, `hooks/buddy-hook.test.mjs`, `src/shared/types.ts` (`HookEvent.config_dir?`), `src/shared/sessions.ts` (`parseHookEvent`, `SessionTracker.reset`), `src/shared/sessions.test.ts`
- [ ] O hook manda `config_dir` com o argumento recebido. Sem argumento, o campo não vai.
- [ ] `parseHookEvent` aceita `config_dir` de até 1 024 caracteres. Recusa vazio, outro tipo ou mais longo.
- [ ] `SessionTracker.reset()` zera as sessões (troca de conta).

### Task 3: Script de hooks
**Files:** Modify `scripts/hooks.mjs`, `scripts/hooks.d.mts`, `scripts/hooks.test.mjs`
**Produces:** `hookCommand(scriptPath, configDir?)`; `defaultConfigDir()`; `settingsPath(configDir?)`; CLI `install|uninstall [pasta]`.
- [ ] Testes:
  - `hookCommand` com a pasta usa barras normais, sem barra no fim.
  - Reinstalar com a pasta troca o comando antigo e continua idempotente.

### Task 4: Main: contas, token, integração e eventos
**Files:** Create `src/main/accounts.ts`, `src/main/accounts.test.ts`; Modify `src/main/usage.ts` (`credentialsPath(dir)`, descartar resposta depois do `stop()`), `src/main/usage.test.ts`, `src/main/integration.ts` (+ teste), `src/main/settings.ts` (`account`, `extraAccounts`), `src/main/tray.ts`, `src/main/index.ts`, `src/shared/types.ts` (`UsageSnapshot.account?`)
**Produces:** `findAccounts(home: string, extra: string[], fs?): Account[]`; `hasCredentials(dir: string, fs?): boolean`; `installIntegration(settingsFile, hookFile, configDir)`; `integrationState(accounts): 'all' | 'some' | 'none'`.
- [ ] Testes:
  - A detecção acha só as pastas com `.credentials.json` e ignora arquivos com nome de pasta.
  - Instalar e remover em duas contas preserva os hooks de terceiros de cada uma.
  - O poller descarta uma resposta que chega depois do `stop()`.
- [ ] Trocar de conta: para o poller, manda "carregando" com o nome novo, cria outro poller e zera as sessões.
- [ ] Procura contas a cada 30 s e a cada abertura do menu. Uma conta nova com o app aberto ganha o hook se todas as outras já têm.

### Task 5: Card
**Files:** Modify `src/renderer/src/components/UsageCard.tsx`, `src/renderer/src/styles.css`, `src/renderer/src/format.ts` (+ teste)
- [ ] O nome da conta aparece discreto no canto de cima do card normal. No compacto, vai nos tooltips e no `aria-label` das barras.

### Task 6: Verificação e docs
- [ ] `npm run typecheck`, `npm test`.
- [ ] README: Bandeja, "Ligar o bonequinho ao Claude Code", "Privacidade e segurança", "Desinstalar". CLAUDE.md: a regra do token e o filtro por conta.
- [ ] Com dados reais (`npm run dev -- --watch`):
  - integração instalada nas duas contas;
  - a troca de conta muda o card;
  - os bonecos reagem só aos eventos da conta ativa.
