# Filtro de dados pessoais: design

## Intenção
Antes de um prompt ir para o Claude, um hook confere se ele tem dado pessoal (CPF, cartão e, se o usuário quiser, e-mail e
telefone). Se tiver, o prompt não sai do computador: o Claude Code mostra o motivo e o usuário tira o dado e envia de novo.
O bonequinho da sessão reage: põe uma folha numa fragmentadora de papel, as tirinhas caem no cesto e saem faísca de "feito".

## Objetivos
- **Barrar o prompt:** hook `UserPromptSubmit` síncrono. Achou dado pessoal: sai com código 2 e escreve no stderr o que achou
  (o tipo, nunca o valor). O Claude Code descarta o prompt e mostra o texto só para o usuário.
- **Funciona com o widget fechado:** a detecção fica toda no hook, sem rede. O widget só é avisado, para animar.
- **Tipos de dado:**
  - CPF, com os dígitos verificadores (formatado ou só números). Sequências repetidas (`111.111.111-11`) não contam.
  - Cartão de crédito: de 13 a 19 dígitos, com espaço ou hífen opcional, Luhn e prefixo de bandeira conhecida.
  - E-mail. Domínios de exemplo (`example.com`, `.org`, `.net`, `.test`, `.invalid`, `localhost`) não contam.
  - Telefone brasileiro formatado: `+55 …`, `(11) …`, `11 98765-4321` ou `98765-4321`.
  - Padrão (na 0.6.0; veja "Depois da 0.6.0"): CPF e cartão ligados. E-mail e telefone aparecem em todo código (autor do `package.json`, `git config`,
    dados de teste) e ficam desligados até o usuário ligar.
- **Tela de configurações:** na seção "Segurança" (desde a 0.6.1; na 0.6.0 ficava em "Claude Code"), o item "Filtro de dados pessoais" (desligado por padrão) e, com ele
  ligado, um interruptor por tipo de dado.
- **Todas as contas:** o hook vai no `settings.json` de cada conta, como a integração. Conta que aparece com o filtro
  ligado ganha o hook.
- **Animação `shredding`:** um estado novo do boneco, com 6 quadros. Ele segura uma folha riscada sobre a fragmentadora, empurra a folha
  para dentro (o LED vermelho acende), as tirinhas caem no cesto e saem estrelinhas por cima. Dura 8 s e volta ao descanso.
  Vence a festa dos fogos, como o aviso e o tonto.
- O `dev:mock` passa pelo estado novo, e o painel de debug consegue forçá-lo (ele lista `BUDDY_STATES`).

## Não objetivos
- **Dados sensíveis do art. 5º, II da LGPD** (saúde, religião, origem racial, biometria…). Não dá para achar com regra
  fixa sem um monte de falso positivo; precisaria de um modelo local. Fica para depois.
- **O que o Claude lê pelas ferramentas** (`Read`, `Bash`, MCP). O filtro vê só o texto digitado. Barrar leitura de
  arquivos seria um `PreToolUse` por caminho, e o `PostToolUse` roda tarde demais (o resultado já foi para o modelo).
- Imagens coladas e o conteúdo de arquivos citados com `@arquivo`.
- RG, CNH, título de eleitor, PIS: formatos que variam por estado ou que se confundem com o CPF.
- Segredos (chaves de API, tokens). Seria outro filtro, com outras regras.
- Um jeito de "passar mesmo assim". Quem precisa mandar um CPF de teste desliga o filtro por um momento.
- **Ser um controle corporativo.** O hook fica no `settings.json` do usuário, que pode tirá-lo. Um DLP de verdade é
  distribuído pela TI nas *managed settings* do Claude Code (com `allowManagedHooksOnly`). O README avisa.

## Abordagens
- **(a) Hook próprio, autocontido (escolhida).** `hooks/buddy-guard.js` lê o prompt, decide sozinho e só avisa o widget
  quando bloqueia. Funciona com o app fechado e não faz o texto do usuário passar por nenhum outro processo.
- (b) O hook manda o prompt ao widget (`127.0.0.1:4747`), que decide. Com o widget fechado, ou o filtro some (o dado sai)
  ou o Claude Code para de funcionar. E o servidor de eventos, que hoje nunca recebe conteúdo, passaria a receber o texto
  inteiro do usuário.
- (c) Esticar o `buddy-hook.js`. Ele é `async` de propósito (o Claude Code não espera) e nunca bloqueia nada: misturar
  os dois papéis quebraria as garantias dele.

## Decisões de implementação
- **O hook (`hooks/buddy-guard.js`):**
  - CommonJS, sem dependências. Exporta `detect(text, kinds)` e `blockMessage(found, lang)` para os testes. Só roda como
    hook quando é o `require.main`.
  - Lê a entrada inteira, pega `prompt` e passa pelos detectores dos tipos ligados.
  - Sem nada: sai com 0, sem escrever nada.
  - Com algo: escreve a mensagem no stderr, avisa o widget (`POST /event` com `PromptBlocked`, o `session_id` e a pasta
    da conta) e sai com 2. O aviso desiste em 500 ms. Com o widget fechado, só não há animação.
  - **Na dúvida, bloqueia:** JSON inválido, `prompt` que não é texto ou uma exceção viram o código 2, com uma mensagem
    dizendo que o filtro não conseguiu conferir o prompt. Se o Claude Code mudar o formato, o usuário percebe na hora
    (e desliga o filtro), em vez de o filtro parar de funcionar em silêncio.
  - Rede de segurança de 2 s: o hook não fica pendurado.
  - As regras não têm backtracking catastrófico: tamanhos limitados e nada de quantificador aninhado ambíguo. Um prompt
    de 1 MB é conferido em milissegundos (há teste).
- **Configuração do hook:** `%APPDATA%\claude-buddy\buddy-guard.json` (`{ "kinds": [...], "lang": "pt" }`), ao lado
  da cópia do hook. O main grava o arquivo ao abrir, ao mudar os tipos e ao mudar o idioma. Assim os interruptores valem
  na hora, sem regravar o `settings.json` de cada conta (nem gerar um backup a cada clique). Arquivo ausente ou inválido:
  CPF e cartão, em português. Tipo desconhecido é ignorado.
- **Registro (`scripts/hooks.mjs`):**
  - `mergeGuard(settings, command)` põe um grupo em `UserPromptSubmit`, `{ type: 'command', command, timeout: 10 }`,
    **sem** `async`.
  - `removeGuard` e `guardCommands` reconhecem o hook pelo nome `buddy-guard.js`.
  - Os hooks do `buddy-hook.js` e os de terceiros ficam intactos. `removeHooks`, `hasHooks`, `ourCommands` e
    `upgradeHooks` continuam só para o `buddy-hook.js`: desligar a integração não desliga o filtro.
  - O comando é o mesmo `hookCommand(arquivo, pasta)` da integração.
- **Timeout:** se o hook passar de 10 s, o Claude Code segue sem ele (o prompt vai). Por isso a detecção é local e rápida.
  O custo de um hook síncrono é abrir o `node` a cada prompt (mais de 1 s com antivírus corporativo): só no envio do
  prompt, não a cada ferramenta.
- **O main é a fonte da verdade:** a preferência `guard: { enabled, kinds }`.
  - Ao abrir, com o filtro ligado: atualiza a cópia do hook, grava a configuração e confere o hook em todas as contas
    (idempotente: conta já certa não é regravada nem ganha backup).
  - Ligar: confere o Node e se há contas (as mesmas caixas de erro da integração), copia o hook, grava a configuração e
    instala em todas. Conta com `settings.json` inválido aparece num aviso; as outras seguem.
  - Desligar: tira o hook de todas as contas. A cópia e a configuração ficam (não fazem nada sem o registro).
- **Evento `PromptBlocked`:** não é um evento do Claude Code, então não entra em `HOOK_EVENTS` nem em `EVENTS`. É o
  `GUARD_EVENT` em `shared/types.ts`, aceito por `parseHookEvent` com as mesmas regras de tamanho. Passa pelo mesmo filtro
  de conta (`isFromAccount`).
- **Sessão (`SessionTracker`):**
  - `PromptBlocked` → `shredding`. Depois de `SHRED_MS` (8 s) sem outro evento, `crew()` devolve `idle`. O main agenda uma
    reavaliação para esse momento, porque a conferida normal é a cada 15 s.
  - **Corrida com o `buddy-hook.js`:** os hooks do mesmo evento rodam juntos, e o `UserPromptSubmit` (→ `thinking`) do
    outro hook pode chegar depois do `PromptBlocked`. Um `UserPromptSubmit` até 3 s (`BLOCK_RACE_MS`) depois de um
    bloqueio, na mesma sessão, é ignorado. Qualquer outro evento vale normalmente.
- **Desenho (`sprites/shredding.ts`):** o boneco fica em pé como nos outros (centro na coluna 16) e a fragmentadora fica à
  direita, nas colunas 24 a 31.
  - Os limites ficam em `left = -8` e `right = 15`, dentro do espaço que os pontos de trabalho já reservam (`WORK_BOUNDS`:
    de −9 a 21). O palco e o teste de sorteio não mudam.
  - A folha é desenhada antes da fragmentadora, então "entra" passando por trás dela.
  - Cores: cabeça em metal (`g`, `G`), fenda preta (`k`), LED vermelho (`r`), folha branca com riscos (`w`, `k`), cesto
    em cinza claro (`G`) e estrelinhas (`s`).
  - Nada em `o`/`O` além do corpo e dos braços.
  - Não entra em `NO_GROOVE`: com música, ele tritura dançando, como nas outras tarefas.

## Privacidade
- O prompt é lido só pelo hook, na máquina do usuário, e não é gravado, logado nem enviado a lugar nenhum.
- O widget recebe só `PromptBlocked`, o `session_id` e a pasta da conta: nem o texto nem o tipo de dado achado.
- A mensagem no stderr diz o tipo ("CPF", "cartão"), nunca o valor. Ela vai só para o usuário: com o código 2 no
  `UserPromptSubmit`, o Claude Code não a passa ao modelo.

## Pontos não verificados
- **O prompt bloqueado some da caixa de texto?** A documentação diz que o Claude Code "apaga" o prompt bloqueado. Se for
  assim, o usuário precisa digitar de novo. Vamos conferir numa sessão de verdade e registrar no README.
- **Extensão do VS Code e app desktop:** os hooks do `settings.json` valem neles também. Falta conferir que a mensagem do
  stderr aparece igual ao terminal.
- **Falso positivo de CPF:** um número qualquer de 11 dígitos passa nos dígitos verificadores 1 vez em 100. Um telefone
  com DDD sem formatação (`11987654321`) pode ser barrado como CPF. Aceitamos: é raro, e a mensagem explica o motivo.

## Depois da 0.6.0

### 0.6.4: avisos e padrão
- **Padrão:** ligado, com todos os tipos (`DEFAULT_GUARD`; `DEFAULT_KINDS = KINDS` no hook). Vale só para quem nunca
  salvou a preferência. Na primeira abertura, `ensureGuardIn` instala o filtro em todas as contas, mas só se o `node`
  estiver no PATH (`hasNode`, conferido só quando falta instalar em alguma conta): sem ele, o hook daria erro a cada prompt.
- **Conta sem o filtro:** `SettingsView.guardAccounts` (`guardByAccount`) diz, conta por conta, se o filtro está nela.
  Com ele ligado, as que faltam (`guardMissing`) aparecem num aviso em destaque, com o nome. Antes o aviso ia no fim do
  texto cinza e passava despercebido.
- **Nenhum tipo marcado:** aviso em destaque. O filtro continua "ligado" (a escolha dos tipos fica guardada).
- **Textos:** a explicação do filtro ficou em duas frases; cada tipo tem a sua (`guardKindHints`), o que também ajuda a
  busca da tela.

### 0.6.5: testar, contas e contador
- **Testar um texto:** uma caixa na seção Segurança. A cada pausa na digitação (250 ms), a tela pede ao main
  (`buddy:guard-test`, até 100 mil caracteres) os tipos que o hook acharia. O main roda o `detect` do próprio hook
  (`detectWithHook`, o `?raw` num contexto `vm` com `require` falso), então a tela e o hook nunca divergem. A resposta diz
  se seria barrado, o que achou mas está desmarcado e se o filtro está desligado. O texto fica só no componente.
- **Situação por conta:** com mais de uma conta e o filtro ligado, uma linha por conta ("Protegida" ou "Sem o filtro").
  O aviso de conta sem filtro ganhou o botão **Tentar de novo** (`retryGuard`).
- **Contador:** "Prompts barrados nos últimos 7 dias", com o detalhe por tipo. O hook anota `{ at, kinds }` em
  `buddy-guard-log.jsonl` ao lado dele, só quando barra por dado achado (a falha de conferência não conta). O main lê
  ao montar a tela e regrava sem as linhas de mais de 30 dias. Funciona com o widget fechado: quem anota é o hook.

### 0.7.0: segredos, CNPJ e arquivos sensíveis
Tira dos "Não objetivos" os segredos e parte do "O que o Claude lê pelas ferramentas".
- **`secret`:** só formatos com prefixo fixo, para ter pouco falso positivo: chave privada (`-----BEGIN … PRIVATE KEY-----`),
  AWS (`AKIA`/`ASIA`), GitHub (`ghp_`… e `github_pat_`), GitLab (`glpat-`), Anthropic e OpenAI (`sk-` com 32+), Slack
  (`xox?-`), Google (`AIza`), Stripe (`sk_live_`, `rk_live_`), npm (`npm_`), JWT e `AccountKey=` do Azure. Chave com
  `example` (as da documentação) não conta. Senha solta (`password=…`) fica de fora: daria falso positivo demais.
- **`cnpj`:** numérico e alfanumérico (emitido desde julho de 2026: 12 posições de dígitos e maiúsculas e 2 dígitos
  verificadores; cada caractere vale o ASCII menos 48). Com letras, só formatado: 14 maiúsculas soltas são um
  identificador qualquer com frequência demais.
- **Trechos:** `find(text, kinds)` devolve `{ kind, start, end }` de cada trecho; `detect` passa a usar ele. Prepara o
  mascarar do plano `2026-12-18-filtro-dados-sensiveis` (0.8.0).
- **Arquivos sensíveis (`GuardPrefs.files`, padrão ligado):** o mesmo script vira também um `PreToolUse` síncrono com o
  matcher `Read|Grep`. Ele olha só o caminho (`file_path` no Read; `path` e `glob` no Grep) e barra `.env` e `.env.*`
  (menos os modelos `.example`, `.sample`, `.template`, `.dist`, `.default(s)`), `id_rsa`/`id_dsa`/`id_ecdsa`/`id_ed25519`,
  `.git-credentials`, `.netrc`, `.pgpass`, `credentials`, `credentials.json`, `.credentials.json` e as extensões `.pem`,
  `.key`, `.p12`, `.pfx`, `.jks`, `.keystore`, `.kdbx` e `.ppk`. Sai com 2 e o stderr vai para o Claude, com o nome do
  arquivo e o pedido de não tentar outro caminho. Anota `file` no registro e avisa o widget (`PromptBlocked`).
  - **Custo:** síncrono, cada Read e Grep espera o `node` abrir (até ~1 s com antivírus corporativo). Por isso o
    `PreToolUse` só é registrado com `files` ligado, e o Bash fica de fora (é a ferramenta mais usada, e conferir um
    comando de shell por nome de arquivo é frágil). `cat .env` pelo Bash continua passando.
- **Migração:** `Settings.guardSeen` guarda os tipos que a tela já mostrava. Ao carregar, `withNewKinds` liga os tipos
  que surgiram depois; quem salvou na 0.6.x (sem `guardSeen`) ganha CNPJ e segredos ligados, e o que desmarcou continua
  desmarcado. Preferência sem `files` (0.6.x) fica com os arquivos ligados. Na abertura, `ensureGuardIn` regrava as contas
  e registra o `PreToolUse` em quem já tinha o filtro.
