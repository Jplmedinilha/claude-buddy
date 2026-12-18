# Filtro de dados sensíveis, mascarar e "eu revisei": plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o filtro de dados pessoais (`hooks/buddy-guard.js`) passa a barrar, antes de o prompt sair do computador, também
os dados sensíveis da LGPD (art. 5º, II: origem racial ou étnica, convicção religiosa ou filosófica, opinião política,
filiação sindical, dado genético, biométrico, de saúde e de vida sexual), os dados de crianças e adolescentes (art. 14) e
mais dados pessoais comuns (RG, data e local de nascimento, endereço, IP, localização, cookies, renda e, opcionalmente,
nome e sobrenome). O bloqueio ganha duas saídas: **enviar mascarado** (redact and go) e **"eu revisei: não são dados
pessoais"**.

**Architecture:** o mesmo hook `UserPromptSubmit` síncrono, autocontido e sem rede. Os tipos novos se dividem em dois
grupos com regras diferentes:
- **Pessoais com formato** (RG, IP, coordenadas, CEP + endereço, cookie): expressão regular + validação, como o CPF hoje.
- **Sensíveis e de crianças**: léxico (termos normalizados, sem acento) + **contexto**. Um termo sensível só bloqueia se
  houver, perto dele, sinal de que fala de uma pessoa: um identificador (nome, CPF, e-mail…), uma predicação ("é
  católico", "foi diagnosticada com"), um substantivo de pessoa ("paciente", "colaborador") ou um par chave-valor com
  valor preenchido (`"religiao": "…"`, coluna de CSV com dados). Há um modo **estrito**, em que o termo sozinho basta.

**Tech Stack:** Node (CommonJS, sem dependências) no hook; PowerShell 5.1 para a área de transferência; Electron 45,
React 19, TypeScript 7 e Vitest 5 no app.

**Versão:** 0.8.0 (implementada a partir do `main` na 0.7.2; resultado e desvios na spec). **Parte do `main` na 0.7.0** (commit `feaf152`, tag `v0.7.0`), que já traz as peças que este plano
usa (conferidas no código em 18/12/2026):
- **Trechos:** o hook exporta `find(text, kinds)`, que devolve `{ kind, start, end }[]` (na ordem de `KINDS` e, dentro
  de cada tipo, do texto). `detect` usa `find`. `DETECTORS` é `{ kind: [regra, conferência(m0, match)] }`.
- **Tipos:** `KINDS`/`GUARD_KINDS` = `cpf`, `cnpj`, `card`, `email`, `phone`, `secret`.
- **Migração:** `Settings.guardSeen` + `withNewKinds` (`shared/guard.ts`). Arquivo sem `guardSeen` vale
  `LEGACY_GUARD_KINDS` (os 4 da 0.6.x). Tipo novo em `GUARD_KINDS` entra ligado para quem já salvou; o que a pessoa
  desmarcou continua desmarcado.
- **Arquivos:** `GuardPrefs.files` (padrão `true`); `mergeGuard(s, cmd, files)` registra um `PreToolUse` com
  `GUARD_TOOLS` = `'Read|Grep'`. O hook decide em `decide(event, config)` e só olha o caminho (`isSecretFile`).
- **Log de bloqueios:** `buddy-guard-log.jsonl` ao lado do hook, uma linha `{ at, kinds }` por bloqueio (arquivo
  sensível vai como `kinds: ['file']`). A tela lê com `readBlocks` (`shared/guard.ts`); `BLOCK_KINDS` = `GUARD_KINDS` +
  `'file'`.
- **"Testar um texto":** o main chama `detectWithHook` (o hook rodado num `vm`), que hoje devolve só os tipos.

**Spec de origem:** `docs/superpowers/specs/2026-12-17-filtro-dados-pessoais-design.md` (este plano tira dela o "não
objetivo" dos dados sensíveis e dos formatos de RG, e revê o "passar mesmo assim").

---

## Viabilidade: o que dá e o que não dá

| Dado ou ação | Dá? | Como | Falso positivo esperado |
|---|---|---|---|
| CPF, cartão, e-mail, telefone (+ `secret`, `cnpj` da 0.7.0) | Já filtra | Regex + validação | Baixo |
| RG | Sim, com rótulo | `RG`/`identidade` perto de `\d{1,2}\.?\d{3}\.?\d{3}-?[\dXx]`; dígito de SP conferido quando o formato for o de SP | Baixo |
| Data de nascimento | Sim, com rótulo | Data perto de `nasc`, `nascimento`, `DN`, `data de nasc.`, `born`, `DOB` | Baixo |
| Local de nascimento | Sim, com rótulo | `natural de`, `naturalidade`, `nascido em <Lugar>` | Baixo |
| Endereço residencial | Sim | Logradouro (`Rua`, `Av.`, `Travessa`, `Alameda`…) + nome + número; ou CEP `\d{5}-\d{3}` perto de logradouro, bairro ou cidade | Médio |
| IP | Sim | IPv4/IPv6 válido, **fora** das faixas privadas, de loopback e de documentação (RFC 1918, 5737, 3849) | Médio (versões `1.2.3.4`) |
| Localização | Sim | Par latitude/longitude com 4+ casas decimais dentro do intervalo válido | Baixo |
| Cookies | Sim | Linha `Cookie:`/`Set-Cookie:` com valor, ou nomes conhecidos (`JSESSIONID`, `PHPSESSID`, `ASP.NET_SessionId`, `_ga`…) com valor | Baixo |
| Renda | Parcial | `salário`, `renda`, `remuneração`, `pró-labore` perto de valor em `R$` | Médio |
| Histórico de pagamentos, hábitos de consumo | Parcial | Só tabela (CSV, JSON) com colunas desse tipo **e** com linhas de dados | Médio |
| Nome e sobrenome | Parcial, opcional | Prenome de uma lista (IBGE) + 1 a 3 palavras com maiúscula (`da`, `de`, `dos` no meio) | Alto em código: desligado por padrão |
| Dados sensíveis (art. 5º, II) | Parcial | Léxico + contexto (Task 3) | Médio; alto no modo estrito |
| Crianças e adolescentes | Parcial | `menor de idade`, `criança`, `adolescente`, idade < 18 perto de pessoa, data de nascimento com menos de 18 anos | Médio |
| Retrato em fotografia | **Não** | O hook vê que há imagem (`attachments`, Claude Code 2.1.348+), mas não o que ela mostra. Reconhecer rosto exigiria modelo local. No máximo, uma opção futura de barrar toda imagem | — |
| Mascarar e enviar sozinho | **Não** | O `UserPromptSubmit` só bloqueia ou deixa passar; não há campo para trocar o texto do prompt (documentação conferida em 18/12/2026) | — |
| Mascarar e reenviar em um passo | **Sim** | Bloqueia, mostra a versão mascarada e a copia para a área de transferência: o usuário cola e envia (Task 5) | — |
| "Eu revisei: não são dados pessoais" | **Sim** | Código de revisão no início do prompt, válido só para os mesmos achados (Task 5) | — |

**Resumo:** barrar antes de ir ao Claude é possível, e o mecanismo já existe. Dados com formato saem com boa precisão.
Os sensíveis só saem por heurística: sempre vai haver falso positivo e falso negativo. Por isso o bloqueio oferece duas
saídas: **enviar mascarado** e **"eu revisei"**. É uma rede de proteção para o usuário, **não um DLP corporativo** (veja
"Limites e conformidade").

## O que acontece no bloqueio

O que a documentação do Claude Code diz (conferido em 18/12/2026, https://code.claude.com/docs/en/hooks):
- A saída do `UserPromptSubmit` aceita só `decision`, `reason`, `additionalContext`, `sessionTitle` e
  `suppressOriginalPrompt`. Nenhuma troca o texto do prompt. O `ask` (pedir confirmação) só existe no `PreToolUse` e
  em outros eventos, não aqui.
- No bloqueio (código 2), o stderr vai só ao usuário, nunca ao modelo. Por padrão, a mensagem termina com
  `Original prompt:` e o prompt enviado.
- O prompt bloqueado ainda pode ficar no histórico de prompts e na transcrição da sessão, que são arquivos locais do
  Claude Code.

As duas saídas, então, são um reenvio:

```
Claude Buddy: prompt bloqueado. Ele parece ter CPF e dado de saúde. Nada foi enviado ao Claude.
• Enviar sem esses dados: a versão mascarada já está na área de transferência. Cole (Ctrl+V) e envie.
• Revisou e não são dados pessoais? Envie de novo começando com #revisado-7K2Q
Versão mascarada:
  Analise o caso do colaborador [CPF-1], [HEALTH-1] desde março…
```

- **Enviar mascarado (redact and go):** cada trecho achado vira um marcador neutro e numerado (`[CPF-1]`, `[NAME-1]`,
  `[HEALTH-1]`). O mesmo valor ganha o mesmo marcador no prompt inteiro, para o Claude ainda entender quem é quem. Os
  marcadores usam o código do tipo em inglês, fora do léxico, e o filtro ignora `[TIPO-n]`: a versão mascarada passa.
- **"Eu revisei" (código de revisão):** `#revisado-XXXX` (ou `#reviewed-XXXX`) no início libera aquele prompt. O código
  sai de um hash dos trechos achados com um sal local: vale só para **esses** dados. Se o prompt ganhar outro dado
  pessoal, o filtro barra de novo, com outro código. Um marcador fixo viraria hábito (`#ok` em todo prompt) e anularia o
  filtro.
- O código e o `#revisado` vão junto ao Claude, como texto. São inofensivos e deixam no histórico da sessão o registro de
  que o usuário revisou.
- Continua o código 2 com stderr, não o JSON com `decision: "block"`: o JSON só vale com código 0, e com código 0 um
  stdout que o Claude Code não entenda vira contexto do modelo. O `suppressOriginalPrompt` fica de fora por isso.

## Global Constraints
- Tudo no hook, sem rede e sem o widget aberto. O prompt nunca é gravado, logado nem enviado (inclusive ao widget, que só
  recebe `PromptBlocked`, a sessão e a pasta da conta).
- A única cópia de texto que o filtro faz é a versão **mascarada**, e só para a área de transferência. Ela vai com os
  formatos que a tiram do histórico do Windows e da sincronização na nuvem (`ExcludeClipboardContentFromMonitorProcessing`,
  `CanIncludeInClipboardHistory = 0`, `CanUploadToCloudClipboard = 0`). Falhou a cópia: a mensagem ainda mostra a versão.
- O hook continua CommonJS, **um arquivo só**, sem dependências: léxico e lista de nomes vão embutidos nele (o main o
  embute via `?raw` e copia um arquivo). Nunca escreve em stdout.
- A mensagem diz a categoria ("dado de saúde", "RG"), nunca o valor nem o termo encontrado. A versão mascarada não tem
  nenhum trecho achado.
- O log de bloqueios (0.6.5) continua sem valores: hora, tipos e a ação.
- Sem backtracking catastrófico: o léxico é casado por tokens (`Set`), não por uma alternação gigante. O teste de 1 MB em
  menos de 1 s continua valendo, agora com todos os tipos ligados e no modo estrito.
- Na dúvida, bloqueia (como hoje): erro no léxico, na configuração ou no código de revisão vira código 2.
- `KINDS` (hook) e `GUARD_KINDS` (`shared/guard.ts`) continuam iguais (`integration.test.ts`).
- Dados de teste só sintéticos: CPFs gerados, nomes e endereços inventados. Nada de dado real em fixture.

## Review Focus
- O código do próprio projeto (`src/**/*.ts`, sem os testes do filtro) passa no modo "com contexto" sem bloquear nada.
- Termos ambíguos (`preto`, `branco`, `negro` em CSS; `PT` como idioma; `health` em `healthCheck`) não bloqueiam sozinhos.
- Esquema sem valor (`religiao: string`, `CREATE TABLE … raca VARCHAR`) não bloqueia; registro com valor bloqueia.
- A versão mascarada de qualquer prompt do corpus passa no filtro e não contém nenhum trecho achado.
- O código de revisão de um prompt não libera outro prompt com um dado a mais, nem o mesmo prompt com outro valor.
- Quem já salvou a preferência ganha os tipos novos pelo campo de tipos já vistos da 0.7.0.
- O tempo do hook sem bloqueio não cresce de forma perceptível (a abertura do `node` continua sendo o custo dominante).

---

## Decisões (aceitas em 18/12/2026, registradas na spec)

As cinco propostas abaixo foram aceitas como estão. A 5 é uma validação que ainda precisa acontecer: a implementação
segue, a divulgação interna espera. Detalhes em `docs/superpowers/specs/2026-12-18-filtro-dados-sensiveis-design.md`.

1. **Padrão dos tipos novos.** Proposta: os pessoais com formato ligados; os sensíveis e de crianças ligados no modo
   "com contexto"; **nome e sobrenome desligado** (aparece em todo commit, fixture e e-mail colado).
2. **O que o "eu revisei" libera.** Proposta: todos os tipos, **menos `secret`** (0.7.0). O código só libera aqueles
   achados exatos, então um CPF de teste ou um nome de fixture pode passar. Uma chave de API nunca deveria ir ao Claude:
   para ela, só o mascarar.
3. **Área de transferência.** Proposta: copiar a versão mascarada por padrão, com interruptor para desligar (quem não
   quer o filtro mexendo na área de transferência só lê a versão na mensagem).
4. **Registrar as liberações no log de bloqueios (0.6.5).** Proposta: sim, como "liberado por revisão", com a hora e os
   tipos, sem valor. O "enviar mascarado" não aparece no log: o hook não sabe se o usuário colou.
5. **Validação com o Encarregado (DPO) e a Segurança da Informação** da lista de categorias, dos termos do léxico e das
   duas saídas, já que o critério do que é "sensível" é jurídico, e o "eu revisei" é uma decisão do usuário sobre o dado.

---

### Task 0: Verificações e spec (sem código no app)
**Files:** Modify `docs/superpowers/specs/2026-12-18-filtro-dados-sensiveis-design.md` (já criada; registrar aqui o
resultado de cada verificação)
- [x] Conferir que o `UserPromptSubmit` não reescreve o prompt nem pergunta ao usuário (documentação, 18/12/2026).
- [ ] Numa sessão real (terminal e extensão do VS Code): o prompt bloqueado continua na caixa de texto ou some? A seta
      para cima o traz de volta? Isso define o texto da mensagem ("cole por cima" ou "cole e envie").
- [ ] Conferir se o conteúdo de `@arquivo` aparece no `prompt` (a documentação só diz que ele não vai em `attachments`).
- [x] Montar o corpus de avaliação **sintético** em `hooks/fixtures/guard-corpus/`: `positivos.txt` (uma frase por
      linha, com a categoria esperada) e `negativos.txt` (prompts típicos de desenvolvimento, trechos de CSS, SQL de
      esquema, logs, nomes de campos). Meta: ≥ 95% dos positivos achados, 0 negativos barrados no modo "com contexto".
- [x] Confirmar a licença da lista de prenomes do IBGE (Censo 2010, "Nomes no Brasil") para embutir no hook.
- [x] Levar as cinco decisões acima ao usuário e registrar a resposta na spec.
- [x] Decidir o padrão de `income` (ligado ou desligado) com o falso positivo medido no corpus.
- [ ] Pedir a validação do DPO e da Segurança da Informação (decisão 5) e registrar o resultado na spec.

### Task 1: Normalização, tokens e contexto (hook)
**Files:** Modify `hooks/buddy-guard.js`, `hooks/buddy-guard.test.mjs`
**Produces:**
- `normalize(text): string` (NFD, sem diacríticos, minúsculas; mantém o tamanho para mapear posições)
- `tokens(text): { word: string, start: number, end: number }[]` (separa `camelCase` e `snake_case`)
- `nearPerson(tokens, index, anchors, window = 12): boolean`
- `keyValueHits(text, keys): number[]` (chave sensível seguida de `:`/`=`/coluna de CSV **com** valor literal)
- [x] Testes: acentos e maiúsculas (`Católica` = `catolica`), `camelCase`, janela de 12 tokens nos dois sentidos,
      chave-valor com valor (`"religiao": "x"`, `religiao=x`, CSV com cabeçalho + linha) e sem valor (`religiao: string`,
      `religiao VARCHAR(20)`, CSV só com cabeçalho).
- [x] Âncoras de pessoa: posições dos identificadores achados (CPF, RG, e-mail, telefone, nome, data de nascimento),
      substantivos de pessoa (`paciente`, `colaborador`, `funcionario`, `cliente`, `aluno`, `candidato`, `titular`,
      `dependente`, `sr`, `sra`…), predicação (`e`, `eh`, `sou`, `esta`, `tem`, `tenho`, `possui`, `portador`,
      `diagnosticad*`, `filiad*`) e primeira pessoa com parentesco (`meu filho`, `minha esposa`).
- [x] Implementar. O teste de 1 MB continua abaixo de 1 s.

### Task 2: Dados pessoais com formato (hook)
**Files:** Modify `hooks/buddy-guard.js`, `hooks/buddy-guard.test.mjs`
**Produces:** tipos novos em `KINDS`: `rg`, `birth`, `address`, `ip`, `location`, `cookie`
- [x] Testes por tipo, com positivos e negativos:
  - `rg`: com rótulo (`RG 12.345.678-9`, `identidade nº …`); sem rótulo não conta; dígito `X`; dígito de SP errado não conta.
  - `birth`: `nascido em 03/04/1990`, `DN: 1990-04-03`, `natural de Campinas`; data solta não conta.
  - `address`: `Rua das Flores, 123`, `Av. Paulista 1000 apto 52`, CEP perto de logradouro; `rua` em texto comum não conta.
  - `ip`: `200.147.3.10` conta; `10.0.0.1`, `192.168.1.1`, `127.0.0.1`, `203.0.113.5`, `0.0.0.0`, `v1.2.3.4`,
    `version 1.2.3.4` não contam; IPv6 global conta, `::1` e `fe80::` não.
  - `location`: `-23.55052, -46.63331` conta; `1.5, 2.5` e fora do intervalo não contam.
  - `cookie`: `Cookie: JSESSIONID=abc…`, `Set-Cookie: sid=…` contam; a palavra `cookie` solta não conta.
- [x] Implementar com os mesmos cuidados de regex de hoje (tamanhos limitados, lookbehind para não começar no meio).
- [x] Os detectores novos entram em `DETECTORS` no formato da 0.7.0 (`[regra, conferência]`), para o `find` devolver
      os trechos deles. Os que pedem contexto (rótulo do RG, logradouro do endereço) conferem pela posição no texto.
- [x] `NAMES` (pt/en) para cada tipo novo.

### Task 3: Dados sensíveis e de crianças (hook)
**Files:** Modify `hooks/buddy-guard.js`, `hooks/buddy-guard.test.mjs`
**Produces:** tipos novos em `KINDS`: `health`, `religion`, `ethnicity`, `politics`, `union`, `genetic`, `biometric`,
`sexual`, `minor`; `LEXICON: Record<kind, { strong: string[], weak: string[], keys: string[], context: string[] }>`
- [x] O léxico (PT e um mínimo em EN), com exemplos do que entra em cada lista:
  - **Saúde:** CID (`CID` + `[A-Z]\d{2}(\.\d)?`), `diagnostico`, `laudo`, `atestado medico`, `HIV`, `cancer`,
    `depressao`, `gestante`, `deficiencia`/`PcD`, `tipo sanguineo`, nomes de doenças crônicas. Fraco: `doente`, `remedio`.
  - **Religião:** `catolico`, `evangelico`, `espirita`, `umbanda`, `candomble`, `judeu`, `muculmano`, `ateu`, `agnostico`.
  - **Origem racial ou étnica:** `etnia`, `autodeclarad*`, `pardo`, `indigena`, `quilombola`, `afrodescendente`.
    Fracos (só com `raca`, `cor` ou `etnia` por perto): `preto`, `negro`, `branco`, `amarelo`.
  - **Opinião política:** `filiado a partido`, `filiacao partidaria`, `militante`, `eleitor de`, `vota em`. Siglas de
    partido só com `partido` por perto (`PT` é também o código do português).
  - **Filiação sindical:** `sindicalizado`, `filiado ao sindicato`, `contribuicao sindical`, `delegado sindical`.
  - **Genético:** `DNA`, `genoma`, `exame genetico`, `mutacao genetica`, `BRCA`.
  - **Biométrico:** `impressao digital`, `biometria`, `template biometrico`, `reconhecimento facial`, `iris`.
  - **Vida sexual:** `orientacao sexual`, `homossexual`, `bissexual`, `vida sexual`, `IST`.
  - **Crianças e adolescentes:** `menor de idade`, `crianca`, `adolescente`, `recem-nascido`, idade `\d{1,2} anos` < 18
    perto de pessoa, data de nascimento com menos de 18 anos (relativa ao relógio do sistema).
  - `keys`: nomes de campo que, com valor, contam sozinhos (`religiao`, `raca`, `cor_raca`, `etnia`, `cid`,
    `diagnostico`, `sindicato`, `partido`, `orientacao_sexual`, `tipo_sanguineo`, `biometria`).
- [x] Regra do modo "com contexto": termo forte + âncora de pessoa na janela; termo fraco + palavra de contexto da
      categoria + âncora; chave com valor conta sozinha. Modo "estrito": termo forte sozinho; fraco com contexto.
- [x] O trecho de um achado sensível é o termo (ou o valor, no par chave-valor). O mascarar tira o atributo sensível; a
      pessoa só some se o identificador dela também foi achado.
- [x] Testes: cada categoria com positivo nos dois modos; negativos do corpus (CSS `color: black`, `lang: 'pt'`,
      `healthCheck`, esquema sem valor, texto sobre a LGPD que só cita as categorias); o corpus da Task 0 bate a meta.
- [x] Mensagem: "Ele parece ter dado sensível (saúde, religião)". Nunca o termo.

### Task 4: Nome, renda e tabelas financeiras (hook)
**Files:** Modify `hooks/buddy-guard.js`, `hooks/buddy-guard.test.mjs`
**Produces:** tipos novos em `KINDS`: `name`, `income`
- [x] `name`: prenome da lista embutida (os ~2 000 mais comuns do IBGE, sem acento, num `Set`) + 1 a 3 palavras com
      maiúscula, com `da`/`de`/`do`/`dos`/`das` no meio. Testes: `Maria Aparecida da Silva` conta; `Maria` sozinha e
      `Rua Maria Antonia` (logradouro) não contam. O tamanho do hook continua abaixo de ~60 KB.
- [x] `income`: `salario`/`renda`/`remuneracao`/`pro-labore` + valor `R$` na janela; tabela com colunas de pagamento ou
      consumo (`valor_pago`, `data_pagamento`, `historico_compras`…) **e** linha de dados.
- [x] Mesmo sem o tipo `name` ligado, o achado de nome serve de âncora para os sensíveis (não bloqueia, só dá contexto).

### Task 5: As duas saídas do bloqueio (hook)
**Files:** Modify `hooks/buddy-guard.js`, `hooks/buddy-guard.test.mjs`
**Produces:**
- `redact(text, hits): string` (marcadores `[KIND-n]`, o mesmo valor normalizado com o mesmo número)
- `reviewCode(hits, salt): string` (4 caracteres base32 do HMAC-SHA256 dos trechos normalizados, únicos e ordenados)
- `readReview(text): string | null` (`#revisado-XXXX` ou `#reviewed-XXXX` no começo, sem diferença de maiúsculas)
- `copyRedacted(text, done)` (PowerShell `-STA`, texto pela entrada padrão em UTF-8)
- [x] Testes do `redact`:
  - Todo trecho achado some; o resto do texto fica igual, byte a byte.
  - O mesmo CPF em dois lugares vira `[CPF-1]` nos dois; dois CPFs diferentes viram `[CPF-1]` e `[CPF-2]`.
  - Trechos sobrepostos (um telefone dentro de um endereço) viram um marcador só, o do trecho maior.
  - A saída passa no `detect` com todos os tipos ligados, no modo estrito, para todo positivo do corpus.
  - O filtro ignora `[KIND-n]`: `[HEALTH-1]` não conta como termo, `[NAME-1]` não conta como âncora.
- [x] Testes do código de revisão:
  - O mesmo prompt dá o mesmo código; mudar um valor, ou acrescentar um achado, muda o código.
  - Ordem e formatação não importam (`123.456.789-09` = `12345678909`).
  - Prompt com o código certo passa (código 0, sem stderr); com o código errado, é barrado e a mensagem traz o certo.
  - Achado de um tipo que o revisado não libera (decisão 2: `secret`) barra mesmo com o código certo, e a mensagem só
    oferece o mascarar.
  - Sem `salt` na configuração, a mensagem não oferece o "eu revisei" (o mascarar continua).
- [x] Mensagem do bloqueio (pt e en) como em "O que acontece no bloqueio". A versão mascarada no stderr é cortada em
      ~1 500 caracteres com "(continua na área de transferência)"; a cópia leva o texto inteiro.
- [x] Área de transferência: `Windows.Forms.DataObject` com o texto e os três formatos de exclusão, sem `Add-Type`,
      `[Console]::InputEncoding = UTF8` (acentos chegam certos). O hook espera o PowerShell só no caminho do bloqueio,
      até 3 s; passou disso, desiste e a mensagem diz que não copiou. A rede de segurança (`SAFETY_MS`) sobe para caber
      nisso, longe dos 10 s do `timeout` do registro.
- [x] Liberado pelo código: escreve no `buddy-guard-log.jsonl` a linha `{ at, kinds, action: 'reviewed' }` (decisão 4).
      O widget não anima (não houve bloqueio).
- [x] `readBlocks` passa a separar as liberações: linha sem `action` é bloqueio (o formato da 0.7.0), `reviewed` vai
      para um total à parte e não soma no contador de bloqueios. Teste com um log misturado, das duas versões.

### Task 6: Preferência, configuração do hook e tela
**Files:** Modify `src/shared/guard.ts`, `src/shared/guard.test.ts`, `src/shared/prefs.ts`, `src/main/settings.ts`,
`src/main/integration.ts` (`writeGuardConfig`), `src/main/index.ts`, `src/renderer/src/settings/SettingsApp.tsx`,
`src/shared/i18n.ts`, `README.md`
**Produces:**
- `GUARD_KINDS` com os tipos novos, na ordem da tela; `GUARD_GROUPS: { personal, sensitive, minors }`
- `GuardPrefs` (que já tem `enabled`, `kinds` e `files`) ganha `mode: 'context' | 'strict'`, `redact: boolean` (copiar
  a versão mascarada) e `review: boolean` (oferecer o "eu revisei")
- `buddy-guard.json` ganha `mode`, `copy`, `review` e `salt` (16 bytes aleatórios, gerados pelo main uma vez e mantidos)
- [x] Migração: hoje o `withNewKinds` **liga** todo tipo fora do `guardSeen`. Pela decisão 1, `name` (e `income`, se
      for decidido desligado) precisa entrar desligado. Mudar o `withNewKinds` para usar o padrão de cada tipo em
      `DEFAULT_GUARD.kinds`, em vez de ligar tudo, e testar: quem vem da 0.7.0 ganha os novos tipos ligados, menos
      `name`; quem vem da 0.6.x também ganha `cnpj` e `secret`.
- [x] Testes de `parseGuard`: sem `mode` vira `context`; sem `redact`/`review` vira `true`; sem `files` continua `true`.
      Quem desligou `email` continua sem ele.
- [x] `readConfig` do hook: sem `mode`, `context`; sem `salt`, sem o "eu revisei"; arquivo ausente, todos os tipos do
      padrão em `context`.
- [x] Mudar modo, cópia ou revisão grava `buddy-guard.json` na hora, sem tocar no `settings.json` das contas.
- [x] Tela, seção "Segurança" → "Filtro de dados pessoais": três grupos (`Dados pessoais`, `Dados sensíveis (LGPD art.
      5º, II)`, `Crianças e adolescentes`), um interruptor por tipo, o seletor do modo ("Com contexto (recomendado)" /
      "Estrito") e os interruptores "Copiar a versão sem os dados" e "Permitir 'Eu revisei'". Cada linha usa
      `Row`/`Toggle`, para entrar na busca.
- [x] "Testar um texto": o `detectWithHook` passa a devolver também a versão mascarada e o código de revisão (o hook
      exporta `redact` e `reviewCode`), e a tela os mostra, para o usuário ver o que aconteceria sem mandar nada ao
      Claude. O texto testado continua sem sair do main.
- [x] Textos nos dois idiomas; `i18n.test.ts` passa. README (en e pt): o que o filtro procura, as duas saídas e o aviso
      de que não substitui o controle da TI.

### Task 7: Conteúdo dos arquivos que o Claude lê (avaliar; pode ficar para depois)
> Adiada na 0.8.0 (veja "Resultado da implementação" na spec).
**Files:** Modify `hooks/buddy-guard.js` (o `decide` do `PreToolUse` da 0.7.0)
- [ ] Hoje o `PreToolUse` (`Read|Grep`) olha só o caminho (`isSecretFile`). Avaliar rodar o `find` no **conteúdo** do
      arquivo pedido ao `Read`. Limites: ler só até N MB, pular binários, e o custo de abrir o `node` a cada leitura.
- [ ] No `Grep`, o conteúdo achado só existe depois de rodar: continua valendo só o caminho.
- [ ] No `PreToolUse` não há como mascarar: o `updatedInput` muda o pedido, não o arquivo. Lá vale só bloquear (ou o
      `ask`, que esse evento aceita, no lugar do "eu revisei").
- [ ] `Bash` e MCP não têm a saída antes de rodar; o `PostToolUse` chega tarde (o resultado já foi ao modelo).
      Registrar na spec que ficam de fora.

### Task 8: Fechamento
- [x] `npm run typecheck` e `npm test` passam (Vitest com o drive em maiúscula: `D:\Projects\claude-buddy`).
- [ ] Teste manual numa sessão real do Claude Code (terminal e extensão do VS Code), com prompts sintéticos:
  - Um por categoria é barrado com a mensagem certa, e o boneco tritura.
  - Ctrl+V da versão mascarada passa, e o Claude recebe os marcadores.
  - O `#revisado-XXXX` passa; o mesmo código num prompt com outro dado é barrado.
  - Com o histórico da área de transferência do Windows ligado (Win+V), a versão mascarada não aparece nele.
- [x] Atualizar a seção "Filtro de dados pessoais" do `CLAUDE.md` (tipos, modo, léxico embutido, mascarar, código de
      revisão, `salt`).
- [x] `release-notes/0.8.0.en.md` e `.pt.md`; subir a versão no `package.json`.

---

## Abordagens consideradas
- **(a) Léxico + contexto no hook (escolhida).** Sem dependência, sem rede, roda em milissegundos e cabe no modelo atual.
  Precisão limitada, compensada pelo contexto, pelo modo e pelas duas saídas do bloqueio.
- **(b) Modelo local de linguagem ou NER (ONNX, BERTimbau…).** Melhor precisão nos sensíveis, mas centenas de MB, carga
  de segundos a cada prompt (o hook abre um `node` novo a cada vez) e dependências nativas no hook. Só faria sentido como
  serviço residente, o que faz o prompt passar por outro processo (a abordagem (b) recusada na spec de origem).
- **(c) Serviço externo de detecção (API de DLP na nuvem).** Mandaria o prompt a um terceiro para decidir se ele pode
  ir a um terceiro: contraria o objetivo e as regras de dados da empresa. Recusada.
- **Mascarar de verdade, sem reenvio:** exigiria ficar entre o Claude Code e a API (um proxy local que reescreve as
  requisições). Mexe no TLS, no token e no caminho de rede que o app hoje não toca, e precisaria de aprovação da TI.
  Fora deste plano.
- **"Eu revisei" com marcador fixo (`#buddy-ok`):** mais simples, mas vira hábito e libera dados que o usuário nem viu.
  Trocado pelo código ligado aos achados.

## Limites e conformidade
- O hook fica no `settings.json` do usuário, que pode tirá-lo. Controle corporativo de verdade é o DLP da TI e hooks
  distribuídos pelas *managed settings* do Claude Code (`allowManagedHooksOnly`). Este filtro ajuda quem quer se proteger;
  não deve ser apresentado como controle de conformidade.
- O "eu revisei" é uma declaração do usuário, sem conferência de mais ninguém. Ele fica registrado no histórico da
  sessão (o código vai no prompt) e, com a decisão 4, no log local. Esse log é do usuário, que pode apagá-lo: não é
  trilha de auditoria.
- A versão mascarada tira só o que o filtro achou. Um dado que a heurística não reconheceu continua nela, e o usuário
  deve conferir antes de colar.
- O Claude Code pode guardar o prompt bloqueado no histórico e na transcrição locais. O filtro impede o envio, não essa
  cópia local.
- Heurística erra nos dois sentidos. Falso negativo: frase sensível sem âncora reconhecível ("a pessoa da mesa 3 é
  evangélica" passa só no modo estrito). Falso positivo: texto que discute as categorias com um nome por perto.
- A lista de categorias, os termos do léxico e as duas saídas devem ser validados pelo Encarregado de Dados (DPO) e pela
  Segurança da Informação antes de qualquer comunicação interna sobre o filtro.
