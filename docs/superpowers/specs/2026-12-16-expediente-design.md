# Expediente e vida dos bonecos: design

Implementado na 0.5.0, na branch `feat/expediente` (PR #5, mesclado e publicado em 2026-12-17). O relatório da
implementação está em `docs/superpowers/plans/2026-12-17-expediente-relatorio.md`. As instruções de branch, commit e
relatório abaixo são as que valiam na época.

> **Para quem vai implementar:** esta spec vai ser implementada sem ninguém acompanhando.
> - Leia o `CLAUDE.md` inteiro antes de começar e siga a ordem das fases (veja "Ordem de implementação").
> - Ao final, escreva as notas da versão, gere o release **0.5.0** no GitHub (como rascunho) e escreva o relatório (veja "Ao terminar").
> - **O app precisa continuar leve.** As regras de "Leveza" valem para tudo e vencem qualquer detalhe desta spec. Se algo não couber nelas, não implemente e registre no relatório.

## Intenção
- **Expediente:** uma barra verde, embaixo das barras de uso, que enche da entrada até a saída, com um solzinho marcando o "agora". Nos marcos do dia (almoço e hora de ir embora), fogos de artifício e bonecos comemorando. Fora do horário, a "hora extra" deixa os bonecos cansados, inclusive no fim de semana.
- **Vida dos bonecos:**
  - videogame de manhã e cerveja depois das 13h;
  - chapéu de festa a sexta-feira inteira;
  - suor com o uso no limite e festa quando a sessão de 5 h reseta;
  - cochilo, alongamento e reação ao clique.
- **Tudo opcional e configurável na tela de configurações.**

## Não objetivos
- Turno que passa da meia-noite (saída antes da entrada). A tela recusa.
- Editar os marcos dos fogos (−60, −15, −5 min etc.). São fixos.
- Som.
- Fogos no modo barra de tarefas (veja "Modos").
- Feriados, banco de horas e qualquer dado vindo da internet.
- Reagir ao resultado de testes ou builds: o hook só repassa o nome da ferramenta, e isso não muda.

## Leveza (regras que valem para tudo)
- **Nenhum `requestAnimationFrame` contínuo novo.** O único loop novo é o dos fogos, que só existe durante um show (no máximo 60 s).
- **Nenhum timer mais rápido que o relógio de 30 s que já existe** (`now` em `App.tsx`).
  - O que depende do horário usa esse `now`: barra, sol, cerveja, sexta-feira, hora extra e lanterna.
  - Os marcos dos fogos usam um `setTimeout` exato para o próximo marco (seis por dia).
  - O cochilo usa um `setTimeout` por boneco parado.
- **Nada de processo, rede ou PowerShell novo.** Nada muda no `media.ts`, no hook ou no polling de uso.
- **Camadas novas** (chapéu, suor, zzz, coração, olheiras, lanterna):
  - seguem o cache do `Buddy`, que só redesenha quando o `look.key` muda;
  - animam a no máximo 4 fps.
- **Canvas sem efeitos caros:** sem `shadowBlur`, sem `filter` e sem `globalCompositeOperation` de brilho.
- **Meta:** com o app ocioso, o uso de CPU fica igual ao de antes. Durante o `finale` dos fogos, até cerca de 5% num notebook comum.

## Preferências

Dois objetos novos em `Settings`, cada um conferido por inteiro, porque os campos dependem uns dos outros. Um campo por vez passaria por estados inválidos.

```ts
/** Minutos desde a meia-noite (0 a 1439), no horário local. */
type Minute = number

export interface Workday {
  enabled: boolean         // false (opt-in: o app é distribuído para gente com outros horários)
  start: Minute            // 480  (08:00)
  end: Minute              // 1020 (17:00)
  /** 0 = domingo … 6 = sábado. */
  days: number[]           // [1, 2, 3, 4, 5]
  lunch: { enabled: boolean; start: Minute; end: Minute }   // true, 720 (12:00), 780 (13:00)
  fireworks: boolean       // true
  /** Os bonecos comemoram nos marcos. Independe dos fogos. */
  celebrate: boolean       // true
  /** Bonecos cansados e barra laranja fora do horário (e o dia todo nos dias fora de `days`). */
  overtime: boolean        // true
}

export interface BuddyLife {
  /** Videogame antes de `beerAt`, cerveja depois. Desligado = cerveja o dia todo, como hoje. */
  games: boolean           // true
  beerAt: Minute           // 780 (13:00)
  fridayHat: boolean       // true
  /** Suor com o uso acima do alerta. */
  sweat: boolean           // true
  /** Comemoração quando a sessão de 5 h reseta. */
  resetParty: boolean      // true
  nap: boolean             // true
  stretch: boolean         // true
  /** Reação ao clique. */
  poke: boolean            // true
}
```

### Validação

- `parseWorkday` e `parseLife` (em `shared/workday.ts` e `shared/life.ts`) conferem cada objeto inteiro.
- **`Workday` válido só se:**
  - os minutos forem inteiros entre 0 e 1439;
  - `start < end`;
  - houver pelo menos um dia, sem repetição, entre 0 e 6;
  - com o almoço ligado, `start < lunch.start < lunch.end < end`.
- **`BuddyLife` válido só se:** `beerAt` estiver entre 0 e 1439 e todos os outros campos forem booleanos.
- Qualquer coisa fora disso vira `null` e é ignorada.

### Onde cada parte entra

- **`SettingChange`:** ganha `{ key: 'workday'; value: Workday }` e `{ key: 'life'; value: BuddyLife }`, chamados por `parseSetting`.
- **`loadSettings`:** passa os dois pelo parse. Inválido ou ausente vira o padrão. Com o almoço ou o videogame desligados, os horários continuam guardados.
- **Renderer:** recebe os dois em `WidgetPrefs.workday` e `WidgetPrefs.life`.
- **Tela de configurações:** recebe os dois em `SettingsView`.
- **Botão "Ver o show":** uma nova ação `previewShow` em `SETTINGS_ACTIONS`. O main repassa ao widget por um canal novo, `buddy:show`, com o nível (`finale`). O show segue `fireworks` e `celebrate`, como um marco de verdade.

## Tela de configurações

Dois grupos. Os horários usam `<input type="time">` com `step=60`, e os dias são botões de liga/desliga.

```
Expediente
  [x] Mostrar o expediente
      Entrada [08:00]   Saída [17:00]
      Dias    (S)(T)(Q)(Q)(S)( S )( D )
  [x] Almoço
      Início  [12:00]   Fim   [13:00]
  [x] Fogos de artifício
  [x] Bonecos comemoram
      11:55, 12:00, 16:00, 16:45, 16:55 e 17:00          [Ver o show]
  [x] Hora extra (bonecos cansados fora do horário e no fim de semana)

Bonecos  (grupo que já existe; os itens novos entram no fim)
  [x] Videogame de manhã, cerveja a partir das [13:00]
  [x] Chapéu de festa na sexta-feira
  [x] Suar com o uso no limite
  [x] Comemorar quando a sessão de 5 h reseta
  [x] Cochilar quando ficam parados
  [x] Alongar depois de 1 h de trabalho
  [x] Reagir ao clique  (só funciona com o click-through desligado)
```

- **Expediente desligado:** os campos do grupo ficam desabilitados, mas visíveis.
- **Valor inválido:**
  - a tela mostra o erro embaixo do campo, por exemplo "A saída precisa ser depois da entrada" ou "O almoço precisa ficar dentro do expediente";
  - a tela não envia nada;
  - o main valida de novo do mesmo jeito.
- **Linha dos marcos:** vem de `milestones(w)`. Some com os fogos e a comemoração desligados.
- **"Ver o show":** habilitado com os fogos ou a comemoração ligados. No modo barra de tarefas, mostra só a comemoração.
- **Textos:** todos em `shared/i18n.ts`, em pt e en.

## Expediente

### Regras (`shared/workday.ts`, puro)

- **`dayProgress(now, w)`** devolve `{ phase, ratio }`.
  - `phase`:
    - `off`: função desligada;
    - `rest`: dia fora de `days`;
    - `before`: antes da entrada;
    - `work`;
    - `lunch`;
    - `done`: até 30 min depois da saída;
    - `after`: depois disso.
  - `ratio`: de 0 a 1, linear no horário do relógio, de `start` a `end`. O almoço conta no tempo: a barra não para nele, ele só aparece marcado.
- **Horário local, sem fuso:** `getHours() * 60 + getMinutes()`.
- **`milestones(w)`:** os marcos do dia (horário e show).
  - Só existem em dias de `days`.
  - Só existem com `fireworks` ou `celebrate` ligados.
  - Marco antes da entrada é descartado (dia curto).
  - Dois marcos no mesmo minuto viram um só, o maior.
- **`nextMilestone(now, w)`** e **`showAt(now, w)`**:
  - um marco só dispara até 90 s depois do horário dele. Quem abre o app às 16:20, ou acorda o PC às 17:10, não vê show atrasado;
  - um show maior substitui o atual, e um menor é ignorado.

### Marcos

| Marco | Padrão | Show | Duração |
|---|---|---|---|
| Almoço − 5 min | 11:55 | `small` | 8 s |
| Início do almoço | 12:00 | `medium` | 15 s |
| Saída − 60 min | 16:00 | `small` | 10 s |
| Saída − 15 min | 16:45 | `medium` | 20 s |
| Saída − 5 min | 16:55 | `big` | 30 s |
| Saída | 17:00 | `finale` | 60 s |

### Barra e sol

- **Onde:** embaixo das barras de sessão e semana, no estilo delas (`UsageCard`), em verde. A cor é uma variável CSS nova, com tons para os temas claro e escuro.
- **Almoço:** o trecho dele vem mais claro, sem o verde.
- **Sol:** um solzinho de 7×7 pixels de arte marca o "agora" em cima da barra, na posição do `ratio`. Depois da saída, vira lua.
  - É um desenho fixo, sem animação.
  - É um canvas pequeno, desenhado uma vez por mudança de forma. A posição muda por CSS.
- **Atualização:** usa o `now` de 30 s que já existe. Nenhum timer novo.
- **Quando aparece:** em `work`, `lunch` e `done`, e em hora extra com atividade (veja abaixo). No resto, o card fica como é hoje.

### Texto da barra

Sai de `strings(lang)`.

| Situação | pt | en |
|---|---|---|
| `work` | `faltam 2h15 · 17:00` | `2h15 left · 17:00` |
| `work`, almoço em até 60 min | `almoço em 25 min` | `lunch in 25 min` |
| `lunch` | `almoço até 13:00` | `lunch until 13:00` |
| `done` | `hora de ir embora!` | `time to go home!` |
| Hora extra num dia de trabalho | `hora extra · 1h20` | `overtime · 1h20` |
| Hora extra num dia fora de `days` | `fim de semana · hora extra 2h10` | `weekend · overtime 2h10` |

### Hora extra

- **Período de hora extra** (só com `enabled` e `overtime` ligados):
  - nos dias de `days`: antes da entrada (`before`) e depois de `done` (`after`);
  - nos outros dias: o dia todo.
- **Em hora extra:** dentro do período, com pelo menos um boneco que teve evento nos últimos 10 min. Ou seja, o Claude Code está sendo usado.
- **Barra:**
  - fica cheia, em laranja (outra variável CSS), com o texto de hora extra;
  - o contador conta desde a primeira atividade vista nesse período, no dia. O renderer guarda esse horário e zera à meia-noite;
  - se o app reiniciar, conta a partir da primeira atividade depois de reabrir. É aceitável, e documentado no README.
- **Bonecos cansados:** valem para os bonecos com evento nos últimos 10 min.
  - Olheiras: uma camada de 2 pixels escuros embaixo dos olhos, em todos os estados.
  - Bocejo: a cada ~20 s, um bocejo de 1 s (boca aberta, como camada), só parado ou trabalhando. Nunca em `waving` nem em `dizzy`.
  - Lanterna de cabeça depois das 19h e antes das 6h: um pixel amarelo na fita do chapéu, como camada. Não ilumina nada (sem brilho no canvas).
- **Posição do rosto:** `head(frame)` dá o canto do chapéu, e o rosto fica num deslocamento fixo dele. Se isso não valer em algum sprite, crie `face(frame)` em `Animation` e teste em todo quadro, como a cabeça.
- **Sem marcos no fim de semana:** nada de fogos nem comemoração de marco.

## Fogos

- **Simulação:** pura, em `src/renderer/src/fireworks.ts`, com o tempo e o sorteio injetados. O desenho fica em `components/Fireworks.tsx`.
- **Canvas:** monta no início do show e desmonta no fim, junto com o `requestAnimationFrame`.
  - Tem o tamanho da janela do widget (`winFor(maxBuddies)`), por cima do card e dos bonecos.
  - Não recebe clique: não usa `{...interactive}`.
  - Pixel art: as partículas são quadrados de 1 pixel de arte, com `imageSmoothingEnabled = false`.
  - O brilho que apaga é feito com 3 ou 4 níveis fixos de cor.
- **Foguete:** sobe de um ponto sorteado da borda de cima do card, sem sair da janela, e estoura em 20 a 40 partículas, com gravidade e vida de cerca de 1,2 s.
- **Cores:** da paleta de `sprites/draw.ts`. Nunca `o`/`O` (corpo dos bonecos) nem `r` (LED da webcam).
- **Intensidade de cada show:**

  | Show | Foguetes/s | Teto de partículas vivas |
  |---|---|---|
  | `small` | 0,7 | 80 |
  | `medium` | 1,5 | 160 |
  | `big` | 3 | 280 |
  | `finale` | 5, com rajadas de 3 nos últimos 10 s | 400 |

- **Teto:** com o teto cheio, o próximo foguete espera. O show termina quando acaba o tempo **e** a última partícula apaga.
- **Sexta-feira:** o `finale` de sexta solta 1,5× mais foguetes por segundo, com o **mesmo teto** (o custo máximo não muda), e usa as cores do chapéu de festa.
- **Agendamento:**
  - um `setTimeout` para `nextMilestone`;
  - ele é rearmado depois de cada show, quando a preferência muda e no `visibilitychange`;
  - se o PC dormir, o timeout dispara atrasado, e a janela de 90 s de `showAt` decide se ainda vale.

## Bonecos comemoram

### Animações e lugar
- **Duas animações novas**, em `MOVES` e não em `BUDDY_STATES`, porque não vêm do Claude Code:
  - **`cheering`:** de pé, pula com os braços para cima. São 4 quadros a 8 fps: agacha, sobe, no alto, cai.
  - **`perchedCheering`:** sentado na beirada do card, balança as pernas e alterna os braços para cima. São 2 quadros a 4 fps.
- **Música:** as duas entram em `NO_GROOVE`. O fone acompanha a cabeça, sem balanço, porque o pulo já é o movimento.
- **Cada um comemora onde está, sem andar:**
  - na cadeira, levanta (`standUp`) e pula na frente dela. A cadeira e o cooler são objetos fixos e ficam;
  - na beirada, usa `perchedCheering`;
  - no ponto de trabalho, os objetos da animação de trabalho somem durante o pulo;
  - quem está andando comemora ao chegar, se o show ainda estiver no ar.
- **Ritmo:** todos pulam juntos. O goal vem com `sync: true`.

### Quem comemora

| Boneco | `small`, `medium`, `big` | `finale` |
|---|---|---|
| Parado (cadeira ou beirada) | O show inteiro | O show inteiro |
| Trabalhando | Só os 3 primeiros segundos | O show inteiro |
| `waving` ou `dizzy` | Nunca: o aviso vence | Nunca |
| Saindo (sessão encerrada) | Nunca | Nunca |

- Um boneco que muda de estado no meio do show segue a tabela com o estado novo na hora.

### Palco e brinde
- **Cenas:** uma comemoração começando cancela as cenas e as trocas de lugar em andamento, e nenhuma nova começa enquanto ela durar.
- **Brinde de fim de expediente:**
  - quando o `finale` acaba, com pelo menos dois bonecos parados, o palco puxa um `toast` na hora;
  - antes de `beerAt` (com o videogame ligado), é um `highFive`.
- **Palco:**
  - `Stage.celebrate(level, now)` guarda `{ level, started, until }`, e `goalFor` consulta a tabela;
  - `StripStage` ganha o mesmo `celebrate`;
  - os mesmos `celebrate` servem para o reset da sessão (veja "Uso").

### Quando não soltar fogos nem comemorar
- **Fogos:** não aparecem com `fireworks` desligado.
- **Comemoração:** não acontece com `celebrate` desligado. Para o reset, vale `resetParty`.
- **Nenhum dos dois:**
  - com o movimento reduzido do Windows, exceto com "Forçar animações";
  - em reunião (`MeetingState` com microfone ou câmera abertos): o show é pulado e a barra continua.

## Videogame e cerveja

- **Regra:** com `games` ligado, antes de `beerAt` os bonecos parados jogam videogame. A partir de `beerAt`, tomam cerveja, como hoje. Vale todos os dias.
- **Duas animações novas,** com os mesmos `bounds` de `idle` e `perched` (o teste de sobreposição não muda):
  - **`gaming`:** sentado na cadeira com um videogame portátil nas mãos. São 2 quadros a 4 fps: os polegares mexem e a tela pisca.
  - **`perchedGaming`:** o mesmo, sentado na beirada.
  - O portátil é genérico, sem lembrar nenhum console de marca.
- **O palco não muda:** ele continua pedindo `idle` e `perched`.
  - Quem troca para `gaming` e `perchedGaming` é o desenho (`Buddy` e `StripBuddy`), pela função pura `restAnim(name, minute, life)`.
  - Antes de `beerAt`, o `grab` (pegar cerveja no cooler ao sentar) é pulado.
  - Na virada para `beerAt`, quem está sentado faz o `grab` uma vez e passa para a cerveja.
- **Brinde:** antes de `beerAt`, o palco não sorteia a cena `toast`, que é de cerveja. Ele recebe `beerTime: boolean` nas opções, atualizado pelo `now` de 30 s.
- **Testes de sprite:** valem as regras de sempre (cabeça em todo quadro, headset, `covers` no portátil para a haste do microfone passar por trás).

## Chapéu de festa na sexta

- **Regra:** com `fridayHat` ligado, a sexta-feira inteira (`getDay() === 5`, horário local), todos os bonecos usam chapéu de festa. Não depende do expediente.
- **Camada:** um cone listrado em cima do chapéu, posicionado por `head(frame)`.
- **Ordem das camadas, de baixo para cima:**
  1. corpo;
  2. olheiras e bocejo;
  3. suor;
  4. fone ou headset (a regra de "uma camada só" entre os dois continua);
  5. lanterna;
  6. chapéu de festa;
  7. zzz e coração.
- **Teste:** um teste novo (`layers.test.ts`) percorre `ANIMATIONS` inteiro e confere que o chapéu, o suor, as olheiras, a lanterna, o zzz e o coração cabem em 32×32 em todo quadro, inclusive no alto do pulo do `cheering`. Se o chapéu não couber no pulo, ele pode ser cortado nesse quadro. O teste documenta isso.

## Uso: suor e reset

- **Regras puras em `shared/mood.ts`,** no padrão de `shared/alerts.ts`.
- **`usageMood(usage, alertAt)`** devolve `calm`, `sweat` ou `panic`, a partir do maior entre `fiveHour` e `sevenDay`:
  - acima de `alertAt` (o alerta que a tela já configura): `sweat`;
  - a partir de 95%: `panic`;
  - sem dados novos (carregando ou erro): mantém o último.
- **Suor** (com `sweat` ligado): uma gota que escorre do lado da cabeça, em todos os bonecos.
  - São 2 quadros a 2 fps.
  - Em `panic`, mais uma gota do outro lado e um tremor de 1 pixel a 4 Hz. Sem tremor com movimento reduzido.
- **`sessionReset(prev, next)`** diz se a sessão de 5 h acabou de resetar. Isso vale quando:
  - os dois snapshots estão `ok`;
  - `prev.fiveHour.utilization ≥ 50`;
  - o `resetsAt` mudou para mais tarde;
  - e o uso caiu pelo menos 30 pontos.
- **Primeiro dado e troca de conta:** o primeiro snapshot depois de abrir ou de um `loading` (troca de conta) só é guardado, sem disparar.
- **Reset** (com `resetParty` ligado): `celebrate('medium')` nos bonecos, sem fogos, com as mesmas regras de quem comemora e de quando não comemorar.

## Cochilo

- **Regra:** com `nap` ligado, um boneco parado **na cadeira** dorme se a sessão dele ficou 10 min sem evento.
  - Olhos fechados (camada no rosto) e "z" subindo, em 3 quadros a 2 fps.
  - Com videogame ou cerveja, dorme segurando.
  - Quem está na beirada não dorme.
- **Detecção no renderer:** o renderer guarda, por slot, quando o estado mudou pela última vez, sem mudar o IPC. Um `setTimeout` de 10 min é armado quando o boneco fica parado e cancelado quando o estado muda.
- **Acordar:**
  - o próximo evento da sessão o acorda com um susto: um ciclo do `cheering`, cerca de 0,5 s, e ele segue o que o estado mandar;
  - o clique também acorda;
  - uma comemoração acorda e ele comemora.
- **Movimento reduzido:** dorme do mesmo jeito, mas sem os "z" subindo.

## Alongamento

- **Regra:** com `stretch` ligado, cada slot guarda "ativo desde": o primeiro estado de trabalho depois de pelo menos 10 min parado, ou do início da sessão. Quando o boneco fica parado e está ativo há 60 min ou mais:
  - ele se alonga uma vez antes de sentar;
  - o "ativo desde" zera.
- **Animação nova, `stretching`:** de pé na frente da cadeira. São 4 quadros a 2 fps: braços para cima, inclina para a esquerda, inclina para a direita, braços para cima. Dura 4 s.
  - Os `bounds` cabem no lugar da cadeira.
  - Entra em `NO_GROOVE`.
- **Nunca interrompe trabalho:** só acontece na transição para parado. Um evento no meio do alongamento cancela o alongamento.
- **Palco:** decidido no `Stage` e no `StripStage`, como a comemoração (um goal com `stretching` no lugar de descanso).

## Clique

- **Regra:** com `poke` ligado, clicar num boneco faz ele dar um pulinho (um ciclo do `cheering`, cerca de 0,5 s) com um coração em cima da cabeça. O coração é uma camada de 1 s.
  - **Easter egg:** 5 cliques em 3 s deixam o boneco `dizzy` por 2 s.
  - **Dormindo:** acorda com o susto.
  - **`waving`:** o clique é ignorado, porque o aviso continua até o Claude Code receber atenção.
- **Área clicável:**
  - um `div` transparente do tamanho do corpo (`BODY_HALF * 2` × cerca de 22 pixels de arte), com `{...interactive}`;
  - acompanha a posição do canvas pelo mesmo `transform`;
  - não é o canvas inteiro, que é quase todo transparente e roubaria clique do que está atrás.
- **Click-through ligado** (o padrão): a área clicável não existe. Clique não funciona nesse modo, e a tela avisa isso ao lado da opção.
- **Mouse preso:** se o boneco andar para fora do cursor parado, o `pointerleave` não dispara. A área chama `setInteractive(false)` quando o boneco começa a andar, e quando desmonta com o mouse em cima, para a janela não ficar segurando o mouse.
- **Faixa da barra de tarefas:** a mesma área no `StripBuddy`, com a mesma regra.

## Notas da versão

As notas são escritas uma vez, nos dois idiomas, e aparecem em dois lugares: no texto do release no GitHub e dentro do app, depois de atualizar.

### Arquivos
- Uma pasta nova, `release-notes/`, com um par de arquivos por versão: `0.5.0.en.md` e `0.5.0.pt.md`.
- **Escritas para quem usa o widget,** não para quem mexe no código. São curtas e dizem o que mudou e onde ligar.
- **Markdown simples:** só `## título`, `- item` e parágrafos. Sem HTML, imagem ou tabela.
- **Formato de cada arquivo:**

  ```md
  ## Novidades
  - **Expediente:** uma barra verde mostra quanto falta para ir embora, com fogos no almoço e na saída. Ligue em Configurações → Expediente.
  - ...

  ## Correções
  - ...
  ```

### No GitHub
- **Antes de criar o rascunho,** o `release.yml` ganha um passo que confere que existem os dois arquivos da versão da tag. Sem eles, o release falha, e nenhuma versão sai sem notas.
- **Texto do release:** o inglês e depois o português, como no README, separados por `---`. Vai num arquivo temporário passado por `--notes-file`.
- **Rascunho que já existe** (o job rodou de novo): `gh release edit "$TAG" --notes-file …` atualiza o texto.
- **Nada muda no updater:** ele só baixa os arquivos do release, como antes.

### Dentro do app
- **Sem rede:** as notas vão embutidas no app. O renderer importa `release-notes/*.md` com `import.meta.glob(…, { query: '?raw', eager: true })`, como o hook já vai embutido via `?raw`. Nada é baixado.
- **Parser puro,** em `shared/releaseNotes.ts`, com teste. Ele transforma o markdown simples em blocos: `{ kind: 'heading' | 'item' | 'text', text }`, com `**negrito**` como único realce.
  - O React desenha esses blocos como elementos.
  - **Nunca `dangerouslySetInnerHTML`.**
- **Tela de configurações,** na seção da versão, que já existe:
  - uma área "Novidades da 0.5.0" com as notas no idioma escolhido;
  - um link "Todas as versões", que usa a ação `openRelease`, que já existe.
- **Primeira abertura depois de atualizar:**
  - `Settings` ganha `lastSeenVersion?: string`. O main compara com `app.getVersion()` por `isNewer(a, b)`, uma comparação semver simples, pura e testada, em `shared/update.ts`.
  - **Versão mais nova que a vista:**
    - uma notificação do Windows: "Claude Buddy 0.5.0 instalado: veja as novidades" / "Claude Buddy 0.5.0 installed: see what's new". Ela respeita a opção `notify`, que já existe;
    - clicar na notificação abre a tela de configurações nas novidades;
    - a área de novidades fica destacada até a tela ser aberta uma vez.
  - **Quem veio de uma versão antiga não tem `lastSeenVersion`.** Se o arquivo de configurações já existia, conta como atualização e mostra as novidades. Só a primeira instalação (sem arquivo) não mostra.
  - **Depois de mostrar,** o `lastSeenVersion` passa a ser a versão atual.
  - **No `dev`** (app não empacotado): nunca notifica. O painel de debug ganha "mostrar novidades".

## Modos

- **Normal:** o card cresce cerca de 16 px quando a barra aparece. O card fica preso embaixo (`y = WIN.h − h`): a borda de cima sobe, e os bonecos e a webcam acompanham.
  - `cardFor` passa a receber se a barra aparece: `cardFor(compact, workday)`.
  - `stage.test.ts` e `webcam.test.ts` rodam também com o card mais alto.
- **Compacto:** a barra entra embaixo das duas barras, e o `COMPACT` cresce do mesmo jeito. Os fogos aparecem.
- **Barra de tarefas:**
  - **sem fogos,** porque a janela é do tamanho da barra (mais o `lift`), e aumentá-la cobriria e travaria o clique em outros apps;
  - a barra vira uma linha verde (ou laranja, na hora extra) de 2 px na base da pílula, sem sol nem texto;
  - comemoração, videogame, chapéu, suor, cansaço, cochilo, alongamento e clique valem na faixa também. O desenho comum fica em `sprites/paint.ts`.

## Debug e mock

- **Painel de debug** (`Ctrl+Shift+D`):
  - um botão por show (`small`, `medium`, `big`, `finale`) e um "reset da sessão";
  - "forçar horário", que soma um deslocamento ao `now` da barra, dos marcos, da cerveja, da sexta-feira e da hora extra;
  - "forçar dia da semana", para ver a sexta e o fim de semana;
  - "forçar uso" (`calm`, `sweat`, `panic`);
  - "dormir agora" e "alongar agora" para o primeiro boneco;
  - combinado com o "forçar estado" que já existe, dá para conferir a tabela de quem comemora.
- **`dev:mock`:**
  - o expediente ligado, com um relógio acelerado (1 h do dia em 1 min), passando por todas as fases, marcos, a virada da cerveja e a hora extra;
  - o uso inventado sobe até `panic` e reseta.

## Arquivos

| Arquivo | Mudança |
|---|---|
| `src/shared/workday.ts` (+ `.test.ts`) | `Workday`, `parseWorkday`, `dayProgress`, `milestones`, `nextMilestone`, `showAt`, hora extra |
| `src/shared/life.ts` (+ `.test.ts`) | `BuddyLife`, `parseLife`, `restAnim`, sexta-feira, lanterna |
| `src/shared/mood.ts` (+ `.test.ts`) | `usageMood`, `sessionReset` |
| `src/shared/prefs.ts` | `workday` e `life` em `SettingChange`, `parseSetting` e `SettingsView`, e `previewShow` |
| `src/shared/types.ts` | `WidgetPrefs.workday`, `WidgetPrefs.life` e o canal `show` em `BuddyApi` |
| `src/shared/layout.ts` | `cardFor(compact, workday)` |
| `src/shared/i18n.ts` | Textos novos (pt e en) |
| `src/main/settings.ts` | `Settings.workday`, `Settings.life`, `DEFAULTS` e a validação em `loadSettings` |
| `src/main/index.ts` | `sendPrefs`, aplicar as mudanças, repassar `previewShow` |
| `src/main/mock.ts` | Relógio acelerado e uso subindo até resetar |
| `src/preload` | `subscribe` do canal `show` |
| `src/renderer/src/fireworks.ts` (+ `.test.ts`) | Simulação dos fogos |
| `src/renderer/src/components/Fireworks.tsx` | Canvas que monta só no show |
| `src/renderer/src/sprites/cheering.ts`, `gaming.ts`, `stretching.ts` | Animações novas |
| `src/renderer/src/sprites/party.ts`, `tired.ts`, `sweat.ts`, `nap.ts`, `heart.ts` | Camadas novas |
| `src/renderer/src/sprites/index.ts`, `music.ts`, `paint.ts` | Registro, `NO_GROOVE`, ordem das camadas |
| `src/renderer/src/stage.ts`, `strip.ts` | `celebrate`, alongamento, brinde, `beerTime` |
| `src/renderer/src/components/Buddy.tsx`, `TaskbarStrip.tsx`, `Crew.tsx` | `restAnim`, camadas, cochilo, área clicável |
| `src/renderer/src/components/UsageCard.tsx` | Barra, sol e hora extra |
| `src/renderer/src/App.tsx` | Agendamento dos marcos, humor do uso, reset, regras de reunião e movimento reduzido |
| `src/renderer/src/components/DebugPanel.tsx` | Os botões novos |
| Tela de configurações (`#settings`) | Grupo "Expediente" e itens novos em "Bonecos" |
| `release-notes/0.5.0.en.md`, `0.5.0.pt.md` | Notas desta versão |
| `src/shared/releaseNotes.ts` (+ `.test.ts`) | Parser do markdown simples |
| `src/shared/update.ts` | `isNewer` (+ teste) |
| `src/main/settings.ts`, `src/main/index.ts` | `lastSeenVersion` e a notificação de versão nova |
| `.github/workflows/release.yml` | Confere as notas e as usa no texto do release |
| `package.json`, `package-lock.json` | Versão 0.5.0 |
| `README.md` | As opções novas, em inglês e em português |
| `CLAUDE.md` | As regras novas que importam para mexer no código (camadas, `restAnim`, `celebrate`) |

## Testes

- **`workday.test.ts`:**
  - fases e bordas (entrada, almoço, saída, saída + 30 min) e dia fora de `days`;
  - `parseWorkday` recusa:
    - saída antes da entrada;
    - almoço fora do expediente;
    - dias vazios ou repetidos;
    - minuto fora de 0–1439;
    - tipo errado;
  - marcos:
    - lista padrão;
    - dia curto;
    - marcos no mesmo minuto;
    - sem marcos com os fogos e a comemoração desligados;
    - sem marcos no fim de semana;
  - `showAt`:
    - dispara no minuto, aos 89 s ainda sim, aos 91 s não;
    - o maior vence;
  - período de hora extra nos dias de trabalho e nos outros, e o contador.
- **`life.test.ts`:**
  - `parseLife`;
  - `restAnim` antes e depois de `beerAt`, e com `games` desligado;
  - sexta-feira e lanterna.
- **`mood.test.ts`:**
  - limites de `sweat` e `panic`;
  - mantém o último sem dados;
  - o reset dispara só nas condições, nunca no primeiro dado nem depois de `loading`.
- **`fireworks.test.ts`:**
  - nunca passa do teto (sexta-feira inclusive);
  - o show termina;
  - nada sai da janela por cima;
  - mesmo sorteio, mesmo resultado.
- **`stage.test.ts`:**
  - a tabela de quem comemora;
  - comemoração cancela cenas e trocas;
  - brinde (ou toca-aqui antes de `beerAt`) depois do `finale`, só com dois parados;
  - sem `toast` antes de `beerAt`;
  - alongamento só na transição para parado, cancelado por evento;
  - movimento reduzido sem comemoração;
  - o teste de sorteio que confere que ninguém encosta em ninguém passa a incluir comemorações e alongamentos.
- **`strip.test.ts`:** as mesmas regras na faixa.
- **`layers.test.ts`:** todas as camadas novas cabem em 32×32 em todo quadro de `ANIMATIONS`.
- **Testes que já cobrem as animações novas sozinhos:** `sprites.test.ts`, `headset.test.ts` e `music.test.ts`.
- **`i18n.test.ts`:** já confere que nenhum texto novo ficou vazio.
- **`releaseNotes.test.ts`:**
  - o parser lê títulos, itens, parágrafos e negrito;
  - o parser ignora o resto sem lançar exceção;
  - a versão do `package.json` tem os dois arquivos de notas, e nenhum está vazio. Este teste lê do disco, então fica num lugar que pode usar `node:fs`, fora do `src/shared`.
- **`update.test.ts`:** `isNewer` (`0.4.0` < `0.5.0` < `0.10.0`, versão igual, texto inválido).

## Ordem de implementação

Cada fase termina com `npm run typecheck` e `npm test` verdes. Rode o Vitest com o drive em maiúscula (`D:\Projects\…`, veja o `CLAUDE.md`).

Se uma fase travar de um jeito que não dá para resolver sem decisão humana:
- desfaça só o que ela deixou quebrado;
- registre no relatório;
- siga para a próxima fase que não depende dela.

1. **Preparação:**
   - leia o `CLAUDE.md`;
   - rode `git status`. Há trabalho em andamento da tela de configurações na branch `feat/configuracoes`: não descarte nada dele;
   - rode typecheck e testes para saber o estado de partida.
2. **Preferências e tela:** `Workday`, `BuddyLife`, parse, `settings.ts`, `prefs.ts`, i18n e os grupos na tela de configurações.
3. **Barra, sol e texto,** com o `cardFor` novo e os testes de palco e webcam ajustados.
4. **Videogame e cerveja** (`gaming`, `perchedGaming`, `restAnim`, `beerTime`).
5. **Chapéu de sexta** e `layers.test.ts`.
6. **Comemoração** (`cheering`, `perchedCheering`, `celebrate` nos dois palcos, brinde).
7. **Uso:** suor, pânico e reset.
8. **Fogos.**
9. **Hora extra:** barra laranja, olheiras, bocejo, lanterna e fim de semana.
10. **Cochilo e alongamento.**
11. **Clique.**
12. **Debug, mock, README e CLAUDE.md.**
13. **Notas da versão:** parser, tela, `lastSeenVersion`, notificação e o passo no `release.yml`.

## Ao terminar

### 1. Verificar
- Rode `npm run typecheck` e `npm test`. Os dois precisam passar. **Sem isso, não siga para o release:** pule para o relatório.
- Rode `npm run dist` para confirmar que a build local sai. O instalador e o portátil ficam em `dist/`.
- **Leveza:** se possível, abra o app (`npm run dev:mock`) e meça a CPU com o app ocioso e durante o `finale`, pelo Gerenciador de Tarefas ou pelo `Get-Counter`. Se não der para medir, diga isso no relatório.

### 2. Notas e versão
- Escreva `release-notes/0.5.0.en.md` e `release-notes/0.5.0.pt.md`, com tudo que chega ao usuário nesta versão. Isso inclui a tela de configurações, que já estava em andamento na branch.
  - Diga que o expediente vem desligado e onde ligar.
  - Diga que o clique pede o click-through desligado.
- Suba a versão com `npm version 0.5.0 --no-git-tag-version`, que atualiza o `package.json` e o `package-lock.json`.
- Rode `npm test` de novo: o teste das notas confere a versão nova.

### 3. Commit
- Confira o `git status` e o `git diff --stat`.
  - **Não entram:** `dist/`, `out/`, `node_modules/`, arquivos de credenciais e o relatório.
  - **Também não entra** esta spec, que fica na raiz, sem commit, como foi pedido.
- Faça o commit na branch atual (`feat/configuracoes`), em português, com tudo junto: a tela de configurações em andamento faz parte desta versão.
  - Assunto sugerido: `Configurações, expediente e vida dos bonecos (0.5.0)`.
  - Termine a mensagem com a linha de coautoria que o ambiente pedir.

### 4. Release no GitHub
1. `git push -u origin feat/configuracoes`.
2. Abra um PR da branch para `main` com `gh pr create`. A descrição em português resume as fases e aponta as notas. **Não faça o merge.**
3. `git tag v0.5.0` no commit da versão e `git push origin v0.5.0`. O `release.yml` confere a tag, roda typecheck e testes, cria o **rascunho** com as notas e anexa o instalador e o portátil.
4. Acompanhe o workflow com `gh run watch` até o fim.
5. **Se o workflow falhar:**
   - corrija, faça um commit novo e mova a tag (`git tag -f v0.5.0` e `git push -f origin v0.5.0`);
   - se tiver sobrado um rascunho v0.5.0 incompleto, apague só ele (`gh release delete v0.5.0 --yes`);
   - **no máximo duas tentativas.** Depois disso, pare e registre no relatório.
6. **Limites:**
   - nunca publique o rascunho, porque a versão só chega aos usuários quando o João publicar à mão;
   - nunca faça merge do PR;
   - nunca mexa em outra tag ou release.
7. **Se um passo for bloqueado** (permissão, `gh` sem login, rede):
   - não tente contornar;
   - deixe tudo commitado localmente;
   - ponha no relatório os comandos exatos que faltaram, na ordem.

### 5. Relatório
Escreva `expediente-relatorio.md` na raiz, sem commit, com:
- o que foi feito em cada fase;
- o que ficou pendente e por quê;
- a saída final do typecheck e dos testes;
- os caminhos da build local;
- as medições de CPU, ou o motivo de não ter medido;
- os links do PR, do rascunho do release e da execução do workflow, ou os comandos que faltaram;
- qualquer decisão tomada sozinha que mereça revisão.

## Pontos em aberto
- **Tela cheia:** no modo normal, os fogos aparecem por cima de uma apresentação em tela cheia. A detecção de tela cheia hoje só roda com o modo barra de tarefas (restrição do CLAUDE.md). Fica como está nesta versão: o show já é pulado em reunião, que é o caso mais comum. A decisão fica para depois.
