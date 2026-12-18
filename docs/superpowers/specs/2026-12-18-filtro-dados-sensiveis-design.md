# Filtro de dados sensíveis, mascarar e "eu revisei": design

Plano: `docs/superpowers/plans/2026-12-18-filtro-dados-sensiveis.md`. Versão alvo: 0.8.0, a partir do `main` na 0.7.0
(commit `feaf152`). Estende `docs/superpowers/specs/2026-12-17-filtro-dados-pessoais-design.md`.

## Intenção
O filtro de dados pessoais passa a barrar também os dados sensíveis da LGPD (art. 5º, II), os de crianças e adolescentes
(art. 14) e mais dados pessoais comuns (RG, nascimento, endereço, IP, localização, cookies, renda e, se o usuário quiser,
nome). Como a detecção dos sensíveis é heurística, o bloqueio passa a oferecer duas saídas: enviar a versão mascarada ou
declarar que revisou e que não são dados pessoais.

## Objetivos
- **Pessoais com formato** (`rg`, `birth`, `address`, `ip`, `location`, `cookie`): expressão regular + validação ou rótulo.
- **Sensíveis** (`health`, `religion`, `ethnicity`, `politics`, `union`, `genetic`, `biometric`, `sexual`) e **crianças**
  (`minor`): léxico embutido no hook + contexto de pessoa. Dois modos: "com contexto" (padrão) e "estrito".
- **Opcionais:** `name` (prenomes do IBGE + sobrenomes) e `income` (renda com valor, tabelas de pagamento e consumo).
- **Enviar mascarado:** o bloqueio mostra a versão com marcadores `[KIND-n]` e a copia para a área de transferência.
- **"Eu revisei":** o bloqueio mostra um código `#revisado-XXXX`, ligado aos trechos achados, que libera aquele prompt.

## Não objetivos
- Mascarar e enviar sem um reenvio do usuário: o Claude Code não permite (abaixo).
- Fotografia: o hook vê que há imagem (`attachments`), não o que ela mostra.
- `Bash`, `Grep` e MCP: a saída não existe antes de a ferramenta rodar.
- Ser controle corporativo ou trilha de auditoria (veja "Limites").

## O que o Claude Code permite (conferido em 18/12/2026)
Fonte: https://code.claude.com/docs/en/hooks.
- A saída do `UserPromptSubmit` aceita só `decision`, `reason`, `additionalContext`, `sessionTitle` e
  `suppressOriginalPrompt`. Nenhuma troca o texto do prompt, e não há `ask` nesse evento.
- No bloqueio, o stderr (ou o `reason`) vai só ao usuário, nunca ao modelo. Por padrão a mensagem termina com
  `Original prompt:` e o texto enviado.
- O prompt bloqueado ainda pode ficar no histórico de prompts e na transcrição locais do Claude Code.
- A entrada traz `prompt` (texto colado já expandido) e, a partir da 2.1.348, `attachments` (imagens e documentos). O
  conteúdo de `@arquivo` não vai em `attachments`; se aparece no `prompt` não está documentado.

## Decisões (aceitas pelo usuário em 18/12/2026)
1. **Padrão dos tipos novos:** os pessoais com formato ligados; os sensíveis e o de crianças ligados no modo "com
   contexto"; `name` desligado (aparece em todo commit, fixture e e-mail colado). Quem já salvou a preferência recebe
   esses padrões pela migração da 0.7.0 (`guardSeen` + `withNewKinds`), que hoje liga todo tipo novo e passa a usar o
   padrão de cada um. **Em aberto:** o padrão de `income`, que a proposta não cobriu (veja "Pontos não verificados").
2. **O "eu revisei" libera todos os tipos, menos `secret`.** O código só vale para aqueles trechos exatos. Chave de API,
   token e chave privada nunca vão ao Claude: para eles, a mensagem só oferece o mascarar.
3. **Área de transferência ligada por padrão**, com o interruptor "Copiar a versão sem os dados" para desligar. A cópia
   sai do histórico do Windows e da sincronização na nuvem (`ExcludeClipboardContentFromMonitorProcessing`,
   `CanIncludeInClipboardHistory = 0`, `CanUploadToCloudClipboard = 0`). Desligada, a mensagem ainda mostra a versão.
4. **As liberações vão ao log de bloqueios** (`buddy-guard-log.jsonl`) como `{ at, kinds, action: 'reviewed' }`, sem
   valor. Linha sem `action` continua sendo bloqueio, e o contador da tela (`readBlocks`) não soma as liberações nos
   bloqueios. O "enviar mascarado" não é registrado: o hook não sabe se o usuário colou.
5. **Validação com o Encarregado de Dados (DPO) e a Segurança da Informação** das categorias, dos termos do léxico e das
   duas saídas, antes de qualquer comunicação interna sobre o filtro. **Situação: pendente.** A implementação pode
   seguir; a divulgação espera essa validação.

## Decisões de implementação
- **Tudo no hook**, como na 0.6.0: CommonJS, um arquivo, sem dependências e sem rede. Léxico e lista de prenomes vão
  embutidos (o main copia um arquivo só). Nunca escreve em stdout.
- **Continua o código 2 com stderr**, não o JSON `decision: "block"`: o JSON só vale com código 0, e com código 0 um
  stdout que o Claude Code não entenda vira contexto do modelo. Por isso o `suppressOriginalPrompt` fica de fora.
- **Trechos:** o mascarar e o código de revisão usam o `find(text, kinds)` da 0.7.0 (`{ kind, start, end }[]`). Os
  detectores novos entram em `DETECTORS` no mesmo formato.
- **Arquivos:** o `PreToolUse` da 0.7.0 (`Read|Grep`, só pelo caminho) não muda nesta versão. Olhar o conteúdo do
  arquivo do `Read` fica em avaliação (Task 7 do plano).
- **Contexto de pessoa:** termo forte + âncora (identificador achado, substantivo de pessoa, predicação ou primeira
  pessoa com parentesco) numa janela de 12 tokens; termo fraco (`preto`, `branco`, siglas de partido) precisa também da
  palavra da categoria (`raca`, `cor`, `partido`); chave sensível com valor literal (`"religiao": "x"`, CSV com linha de
  dados) conta sozinha. Esquema sem valor não conta. No modo estrito, o termo forte basta.
- **Marcadores:** `[KIND-n]`, com o código do tipo em inglês (fora do léxico). O mesmo valor normalizado tem o mesmo
  número no prompt inteiro. Trechos sobrepostos viram um marcador só, o do maior. O filtro ignora `[KIND-n]`: a versão
  mascarada passa.
- **Código de revisão:** 4 caracteres base32 do HMAC-SHA256, com um `salt` local, dos trechos normalizados, únicos e
  ordenados. Aceito como `#revisado-XXXX` ou `#reviewed-XXXX` no início, sem diferença de maiúsculas. O `salt` são 16
  bytes aleatórios que o main gera uma vez e grava em `buddy-guard.json`; sem ele, a mensagem não oferece o "eu revisei".
  O sal impede que o código, que aparece na tela, ajude a adivinhar um CPF.
- **Mensagem:** os tipos achados (nunca o valor nem o termo), as duas saídas e a versão mascarada, cortada em ~1 500
  caracteres (a área de transferência leva o texto inteiro).
- **Área de transferência:** PowerShell `-STA`, sem `Add-Type`, texto pela entrada padrão em UTF-8. O hook espera até
  3 s, só no caminho do bloqueio; a rede de segurança (`SAFETY_MS`) sobe para caber nisso, longe dos 10 s do registro.
- **Preferência:** `GuardPrefs` ganha `mode`, `redact` e `review` (ambos `true` por padrão); `buddy-guard.json` ganha
  `mode`, `copy`, `review` e `salt`. Mudar qualquer um grava o arquivo na hora, sem tocar no `settings.json` das contas.
- **Tela:** três grupos (dados pessoais, sensíveis, crianças), o seletor do modo e os dois interruptores das saídas. O
  "Testar um texto" mostra também a versão mascarada e o código (`detectWithHook` passa a devolvê-los).

## Privacidade
- O prompt original não é gravado, logado nem enviado pelo filtro. O widget continua recebendo só `PromptBlocked`, a
  sessão e a pasta da conta.
- A única cópia que o filtro faz é a versão mascarada, para a área de transferência, fora do histórico e da nuvem.
- O log guarda hora, tipos e ação. Nunca valor, termo ou trecho.

## Limites
- O hook fica no `settings.json` do usuário, que pode tirá-lo. Controle corporativo é o DLP da TI e hooks das *managed
  settings* (`allowManagedHooksOnly`).
- O "eu revisei" é uma declaração do usuário, sem conferência de mais ninguém. Fica no histórico da sessão (o código vai
  no prompt) e no log local, que o usuário pode apagar: não é trilha de auditoria.
- A versão mascarada tira só o que o filtro achou. O usuário deve conferir antes de colar.
- O Claude Code pode guardar o prompt bloqueado no histórico e na transcrição locais.
- Heurística erra nos dois sentidos: frase sensível sem âncora passa no modo "com contexto"; texto que discute as
  categorias perto de um nome pode ser barrado.

## Pontos não verificados
- O prompt bloqueado continua na caixa de texto, ou some? A seta para cima o traz de volta? Define o texto da mensagem.
- O conteúdo de `@arquivo` aparece no `prompt`?
- A mensagem do stderr aparece igual no terminal e na extensão do VS Code.
- A licença da lista de prenomes do IBGE (Censo 2010, "Nomes no Brasil") permite embuti-la no hook.
- O padrão de `income`: ligado como os pessoais ou desligado como `name`. Decidir depois de medir o falso positivo no
  corpus da Task 0.

## Resultado da implementação (18/12/2026)
Implementado na branch `feat/filtro-sensiveis-0.8.0`, versão 0.8.0.

**Verificado:**
- Corpus sintético em `hooks/fixtures/guard-corpus/` (60 positivos, 46 negativos de desenvolvimento): 100% dos positivos
  achados e nenhum negativo barrado no modo "com contexto". No estrito, os negativos que só falam do assunto (texto sobre a
  LGPD, `enum Raca`, "cor preta do botão") são barrados, como esperado. O código do próprio `src/` passa pelos tipos
  novos sem bloqueio (há teste).
- A versão mascarada de todo positivo passa no modo estrito com todos os tipos (há teste).
- Área de transferência nesta máquina (Windows 11, antivírus corporativo): o texto chega com os acentos certos, com os
  três formatos de exclusão. O PowerShell com o Windows Forms leva de 2,6 a 3 s: o limite de 3 s do plano falhava uma vez
  em três. Ficou `COPY_TIMEOUT_MS` = 5 s e `SAFETY_MS` = 6 s, longe dos 10 s do Claude Code (que deixariam o prompt
  passar). Um bloqueio com cópia leva ~4,5 s do começo ao fim.
- 1 MB de texto patológico em menos de 1 s, com todos os tipos e nos dois modos. O teste mede tempo de CPU do processo:
  com a suíte inteira rodando junto, o tempo de relógio passava de 1 s por fila de CPU, não pelo algoritmo.

**Decidido na implementação:**
- **`income` ligado por padrão**, mas no modo "com contexto" a palavra (salário, renda) precisa de uma pessoa por perto,
  como os sensíveis: "o salário mínimo é R$ 1.518" passa. Chave com valor (`salario: R$ 4.200`) e tabela de pagamentos com
  dados contam sozinhas.
- **Prenomes:** lista própria de ~370 prenomes comuns, sem acento, em vez da lista do IBGE. A licença deixa de ser questão.
- **RG:** só com o rótulo. O de 8 dígitos + verificador é conferido pela conta de SP; um RG de outro estado no mesmo
  formato (o do RJ, por exemplo) com o verificador "errado" pela conta de SP não é achado.
- **Chave e valor:** o valor não conta quando é um rótulo do campo (dicionário de tradução, enum): 5 palavras ou mais,
  termina com ponto, cita a categoria ou o nome do campo, ou começa como ele (`religion: 'Religião'`). Uma tabela precisa
  de duas colunas com nome no cabeçalho (uma lista `'rg',` em código não é tabela).
- **Biometria e genética** não aceitam predicação como pessoa ("o sistema tem reconhecimento facial" passa): só
  identificador ou substantivo de pessoa.
- **Idade:** número menor que 18 + "anos" perto de um substantivo de pessoa; tempo ("há 5 anos", "5 anos de casa") não
  conta.
- **Sal:** fica no próprio `buddy-guard.json` (o main reaproveita o gravado, `guardSalt`), não nas preferências do app.
- **Arquivo do hook:** ~68 KB com o léxico e os prenomes (o plano previa ~60 KB). O custo dominante continua sendo abrir o
  `node`.
- **Task 7 (conteúdo dos arquivos do `Read`):** fica para depois. O `PreToolUse` continua olhando só o caminho; `Bash`,
  `Grep` e MCP ficam de fora (a saída não existe antes de a ferramenta rodar).

**Ainda não verificado:**
- Numa sessão real (terminal e extensão do VS Code): a mensagem, o Ctrl+V da versão mascarada, o `#revisado-XXXX`, o
  prompt bloqueado na caixa de texto e a seta para cima.
- O conteúdo de `@arquivo` no `prompt`.
- O histórico da área de transferência (Win+V) sem a versão mascarada: os formatos de exclusão estão lá, mas o Win+V não
  foi aberto.
- A validação do DPO e da Segurança da Informação (decisão 5): pendente; a divulgação interna espera.
