# Contas do Claude Code: design

## Intenção
Quem usa mais de uma conta do Claude Code no mesmo Windows (por exemplo, trabalho em `~/.claude` e pessoal em `~/.claude-my`, via `CLAUDE_CONFIG_DIR`) escolhe na bandeja qual conta o widget acompanha. O card mostra o uso dessa conta, e os bonecos reagem só às sessões dela. A troca é instantânea, sem reiniciar nenhuma sessão.

## Objetivos
- Item "Conta do Claude Code" na bandeja: uma opção por conta, um separador e "Adicionar pasta…". Sempre uma conta de cada vez.
- **Detecção:** pastas do home chamadas `.claude` ou `.claude-*` que tenham `.credentials.json`. O nome mostrado é o nome da pasta.
- **"Adicionar pasta…":** escolhe uma pasta em outro lugar. Só aceita pasta com `.credentials.json` e explica o motivo quando recusa. A pasta fica salva nas configurações do app.
- **Conta ativa:** fica salva nas configurações. O padrão é `~/.claude`, se existir; senão, a primeira encontrada. Se a pasta ativa sumir, o widget passa para a primeira disponível.
- **Card:** mostra a conta ativa de forma discreta, no canto de cima. No compacto, só no tooltip.
- **Ao trocar de conta:**
  - limpa os dados antigos, volta para "carregando" e consulta na hora;
  - zera as sessões e passa a seguir só a conta nova;
  - o card nunca mostra os números de uma conta com o nome de outra.
- **Integração:**
  - O item "Integração com o Claude Code" instala o hook em todas as contas detectadas e remove de todas. Ele fica marcado só se todas as contas tiverem o hook.
  - Uma conta nova ganha o hook se a integração estiver ligada.
- **Hook:**
  - Cada comando passa a pasta da conta como argumento, com barras normais: `node "C:/…/buddy-hook.js" "C:/Users/…/.claude-my"`.
  - O hook lê esse argumento e manda `config_dir` junto com os três campos de sempre.
  - Um hook antigo, sem o argumento, conta como `~/.claude`.
- `npm run hooks:install` e `npm run hooks:uninstall` aceitam uma pasta. Sem ela, usam `CLAUDE_CONFIG_DIR` ou `~/.claude`.

## Não objetivos
- Mostrar duas contas ao mesmo tempo.
- Renovar o login de qualquer conta. Isso continua sendo do Claude Code.
- Descobrir contas fora do home sem que o usuário aponte a pasta.

## Abordagens
- **(a) O hook diz de qual conta veio (escolhida).** O comando instalado em cada `settings.json` leva a pasta da conta, e o main filtra os eventos. O hook não depende de variável de ambiente e funciona mesmo que o Claude Code não repasse `CLAUDE_CONFIG_DIR` aos hooks.
- (b) O hook lê `CLAUDE_CONFIG_DIR` do ambiente. É mais simples, mas depende de como o Claude Code foi aberto. Com a VS Code, a variável vem de `claudeCode.environmentVariables`, e um terminal aberto à parte não a teria.
- (c) Uma porta por conta. Seria mais complicado, e o servidor de eventos teria que escutar em várias portas.

## Decisões de implementação
- **Regras puras em `src/shared/accounts.ts`:** nome de pasta de conta, normalização de caminho, escolha da conta ativa e o filtro de eventos.
  - A comparação de caminhos ignora maiúsculas e minúsculas, trata `\` e `/` como iguais e ignora a barra no fim.
  - A leitura do disco fica em `src/main/accounts.ts`, com o `fs` injetado.
- **Ordem na bandeja:** `.claude` primeiro, depois as outras pastas do home em ordem alfabética, depois as pastas adicionadas, na ordem em que entraram.
- **Quando procurar contas:** na abertura do app, a cada vez que o menu da bandeja abre (o menu é montado na hora) e a cada 30 s. Assim, uma pasta nova aparece sem reiniciar, e a regra "a pasta ativa sumiu" vale logo.
- **Conta nova e a integração (decisão minha):** "integração ligada" quer dizer que todas as contas já conhecidas têm o hook. Uma conta que aparece com o app aberto ganha o hook nesse caso. Uma conta que apareceu com o app fechado só ganha o hook ao religar o item. Assim, o app não reinstala o hook numa conta de onde o usuário o tirou à mão.
- **"Adicionar pasta…" também passa para a conta adicionada (decisão minha).** Quem adiciona uma conta quer ver o uso dela. Uma pasta que já foi detectada no home não é salva de novo: só vira a ativa.
- **Card (decisão minha):** o nome da conta só aparece com 2 contas ou mais. Com uma só, ele não ajuda em nada e ocupa espaço.
- **Nome e números sempre juntos:** o nome da conta viaja dentro do `UsageSnapshot` (`account`). O main troca de conta assim:
  1. Para o poller antigo. Uma resposta que chegue depois do `stop()` é descartada.
  2. Manda "carregando" já com o nome novo.
  3. Cria um poller para a conta nova.
- **Eventos:** `parseHookEvent` aceita `config_dir` opcional, de até 1 024 caracteres; o `session_id` continua limitado a 200. Se o campo vier e for inválido, o evento é recusado. O main ignora eventos de outra conta. Um evento sem `config_dir` conta como `~/.claude`.
- **Token:** é lido de `<pasta>/.credentials.json` pela injeção que já existe em `createUsagePoller({ readToken })`. Continua sendo relido a cada consulta, sem renovar e sem log.
- **Menu dinâmico:** em vez de `setContextMenu`, o tray monta o menu a cada clique com o botão direito (`popUpContextMenu`). Isso também resolve o aviso antigo de que mudanças feitas por fora só apareciam depois de reiniciar.

## Segurança
- O caminho da conta vai do hook ao widget por `127.0.0.1`, com as mesmas defesas de sempre. O corpo continua limitado a 4 KB.
- O hook continua sem dependências e sai sempre com 0, sem escrever nada. Ele repassa só `hook_event_name`, `session_id`, `tool_name` e `config_dir`.
- O token de cada conta só sai do disco para `api.anthropic.com`.
