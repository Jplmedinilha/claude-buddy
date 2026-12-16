# Claude Buddy

[![Downloads da versão atual](https://img.shields.io/github/downloads/Jplmedinilha/claude-buddy/latest/Claude-Buddy-setup.exe)](https://github.com/Jplmedinilha/claude-buddy/releases/latest)

Widget flutuante para Windows que mostra o uso do seu plano do Claude (sessão de 5 h e semana) e tem bonequinhos em pixel art, um por sessão, que reagem ao que o Claude Code está fazendo.

## Requisitos

- Windows 10 ou 11.
- Claude Code instalado e com login feito. O widget lê o login dele, então não precisa de chave de API.
- [Node.js](https://nodejs.org) no PATH, para o bonequinho reagir ao Claude Code. O hook roda com `node`. Sem ele, o card de uso funciona, mas o bonequinho fica sempre na cadeira.

## Instalar

Baixe o instalador da última versão: [Claude-Buddy-setup.exe](https://github.com/Jplmedinilha/claude-buddy/releases/latest/download/Claude-Buddy-setup.exe). Todas as versões ficam em [Releases](https://github.com/Jplmedinilha/claude-buddy/releases).

| Arquivo | Para quê |
|---|---|
| `Claude-Buddy-setup.exe` | Instala para o seu usuário, com atalho no menu Iniciar e desinstalador. Se atualiza sozinho |
| `Claude-Buddy-portable.exe` | Roda sem instalar; dá para levar num pendrive. Só avisa quando há versão nova |

- **Onde fica:** o instalador não pergunta nada. Ele põe o app em `%LOCALAPPDATA%\Programs\claude-buddy` e abre. Não pede administrador, nem para instalar nem para atualizar.
- **Sem assinatura:** os executáveis não são assinados, então o Windows SmartScreen pode avisar na primeira vez. Clique em **Mais informações** e depois em **Executar assim mesmo**.
- **Versão 0.1.0 instalada em `C:\Program Files`:** desinstale antes, em "Adicionar ou remover programas". O instalador novo fica na sua pasta de usuário e não consegue remover a cópia de lá.

## Atualizações

O app instalado procura versão nova no GitHub 30 segundos depois de abrir e depois a cada 6 horas.

- **Instalado:** baixa a versão nova em segundo plano. Quando ela está pronta, o menu da bandeja mostra **Reiniciar e instalar a versão X.Y.Z**. Se você não clicar, ela instala quando o app fechar. Depois de instalar, o app reabre sozinho, com as configurações e a integração como estavam.
- **Portátil:** não se atualiza sozinho. O menu mostra **Baixar a versão X.Y.Z**, que abre a página do release.
- **Instalado numa pasta que pede administrador** (como `C:\Program Files`): também só avisa. O item explica como trocar pela instalação na sua pasta de usuário.
- **Desligar:** desmarque **Procurar novas versões** na bandeja. Aí o app não consulta o GitHub sozinho. **Procurar versão nova agora** consulta na hora, mesmo desligado.
- **Privacidade:** a consulta só baixa do GitHub a lista de versões. O app não manda nenhum dado.

## Ligar o bonequinho ao Claude Code

Enquanto a integração estiver desligada, o widget mostra um aviso: **⚠ Integração desligada** no canto do card, ou um **!** amarelo na quina do card compacto e da pílula da barra de tarefas. Clique no aviso e confirme em **Ativar**. O aviso funciona mesmo no modo click-through e não aparece com **Esconder boneco** ligado, porque sem bonecos a integração não muda nada.

Outro caminho: clique com o botão direito no ícone do Claude Buddy na bandeja e marque **Integração com o Claude Code**.

O app copia o hook para a pasta de dados dele (`%APPDATA%\claude-buddy\buddy-hook.js`) e o registra no `settings.json` de **todas** as contas do Claude Code (veja [Contas](#contas)):

- Cada conta recebe o comando com a própria pasta, por exemplo `node "C:/Users/voce/AppData/Roaming/claude-buddy/buddy-hook.js" "C:/Users/voce/.claude-my"`. É assim que o widget sabe de qual conta veio cada evento.
- Antes de gravar, faz um backup ao lado de cada arquivo (`settings.json.buddy-backup-<data>`).
- Hooks de outras ferramentas ficam como estavam.
- Marcar de novo não duplica nada.
- O item fica marcado só quando todas as contas têm o hook com a própria pasta. Se uma conta nova aparecer com a integração ligada, ela recebe o hook sozinha.

Com o repositório, dá para instalar numa conta só: `npm run hooks:install -- C:\Users\voce\.claude-my`. Sem a pasta, vale a do `CLAUDE_CONFIG_DIR` ou, sem ele, `%USERPROFILE%\.claude`.

Sessões do Claude Code que já estavam abertas precisam ser reiniciadas. Para conferir, use `/hooks` dentro do Claude Code.

Se a integração já estava ligada numa versão anterior, o item aparece desmarcado: marque de novo. O comando antigo não levava a pasta da conta, então o widget contaria todos os eventos como se fossem da `.claude`.

Desmarcar o item remove só os hooks do Claude Buddy, de todas as contas.

## Contas

Se você usa mais de uma conta do Claude Code (por exemplo, a do trabalho em `.claude` e a pessoal em `.claude-my`, com `CLAUDE_CONFIG_DIR`), escolha em **Conta do Claude Code**, na bandeja, qual o widget acompanha. Uma por vez.

- **Quais aparecem:** as pastas `.claude` e `.claude-<nome>` do seu usuário que têm login (`.credentials.json`). O nome no menu é o nome da pasta.
- **Outra pasta:** use **Adicionar pasta…** e escolha a pasta de configuração da conta (a mesma do `CLAUDE_CONFIG_DIR`). Só vale pasta com login: se faltar o `.credentials.json`, o widget explica e não adiciona.
- **Trocar:** é na hora, sem reiniciar nada. O card volta para "Carregando…" e consulta o uso da conta nova. Os bonecos zeram e passam a seguir só as sessões dessa conta.
- **No card:** com mais de uma conta, o nome da conta aparece pequeno no canto de cima. No modo compacto, aparece no tooltip das barras.
- **Pasta sumiu:** o widget passa para a primeira conta que achar e volta para a escolhida quando a pasta voltar.

Começa pela `.claude`, se ela existir. O widget procura contas novas a cada 30 segundos e sempre que você abre o menu.

## Bandeja

Na primeira vez, **Modo click-through**, **Modo barra de tarefas**, **Reagir à música** e **Reagir a reuniões** já vêm ligados. O que você mudar fica salvo e vale na próxima vez que o widget abrir.

| Item | O que faz |
|---|---|
| Travar posição | Impede arrastar o widget sem querer |
| Modo click-through | Os cliques atravessam o widget e vão para a janela de baixo. Para arrastar o card ou a pílula, desligue. O aviso da integração continua clicável |
| Modo compacto | Card menor, só com as duas barras. Passe o mouse numa barra para ver a porcentagem e quando reseta. Não vale no modo barra de tarefas |
| Modo barra de tarefas | Uma faixa presa em cima da barra de tarefas do Windows, com os bonecos e as barras de uso (veja [Modo barra de tarefas](#modo-barra-de-tarefas)) |
| Esconder boneco | Some os bonecos, as cadeiras, o cooler e a webcam. Fica só o card (com a luz "no ar", se estiver em reunião), e a leitura de música para |
| Opacidade | 100%, 80% ou 60% |
| Forçar animações | Anda e pula mesmo com "Efeitos de animação" desligado no Windows |
| Reagir à música | Fone e dança quando o Spotify está tocando (veja abaixo) |
| Reagir a reuniões | Luz "no ar", headset e webcam quando o Teams está em reunião (veja abaixo) |
| Iniciar com o Windows | Abre junto com o Windows (também na versão portátil) |
| Conta do Claude Code | Qual conta o widget acompanha, e **Adicionar pasta…** para uma conta fora do lugar padrão (veja [Contas](#contas)) |
| Integração com o Claude Code | Liga ou desliga os hooks em todas as contas (veja acima) |
| Atualizar agora | Consulta o uso do plano na hora |
| Claude Buddy X.Y.Z | A versão instalada (só informa) |
| Procurar novas versões | Procura versão nova sozinho (veja [Atualizações](#atualizações)) |
| Procurar versão nova agora | Procura na hora e mostra o resultado |
| Reiniciar e instalar a versão X.Y.Z | Aparece com uma versão nova baixada: fecha, instala e reabre |
| Baixar a versão X.Y.Z | No portátil, aparece com uma versão nova: abre a página do release |
| Sair | Fecha o widget |

Para mover o widget, desligue o click-through e arraste o card. A posição fica salva.

## O que o bonequinho faz

| Claude Code | Bonequinho |
|---|---|
| Parado, terminou ou fechou a sessão | Na cadeira de praia, com uma cerveja do cooler |
| Recebeu seu pedido e ainda não usou ferramenta | Pensando |
| Edit, Write, MultiEdit, NotebookEdit | Martelando |
| Read, Grep, Glob, LS | Lendo um livro |
| Bash, PowerShell | Digitando no notebook |
| WebSearch, WebFetch | Olhando pelo binóculo |
| Task, Agent | Apitando |
| MCP e outras ferramentas | Carregando uma caixa |
| Pediu sua atenção (Notification) | Levantando a placa "EI!" |
| Terminou com erro (StopFailure) | Tonto |

Depois de 3 minutos sem eventos, a sessão conta como parada e o bonequinho volta a descansar.

## Várias sessões

Cada sessão do Claude Code aberta ganha o próprio bonequinho, até 3. Cada um tem um tom de laranja um pouco diferente e faz o que a sessão dele manda.

- **Quando aparece:** assim que você abre o Claude Code ou manda o primeiro pedido. Ele chega andando pela direita.
- **Quando vai embora:** quando a sessão fecha ou depois de 30 minutos sem eventos. Ele sai andando pela direita.
- **Mais de 3 sessões:** aparecem as 3 que mandaram eventos por último. Cada boneco mantém a cor enquanto a sessão dele existir.
- **Descanso:** além da cadeira de sempre, há uma segunda cadeira do outro lado do cooler. O terceiro senta na beirada do card, com as perninhas penduradas.
- **Sozinho:** ele também anda de vez em quando. Parado, troca a cadeira pela beirada do card e depois volta. Trabalhando, muda de ponto de trabalho.
- **Um em cima do outro, nunca:** cada um tem o seu lugar para trabalhar e para descansar. Andando, um pode passar na frente do outro.

De vez em quando, eles fazem alguma coisa juntos:

| Situação | O que acontece |
|---|---|
| Um digitando e outro parado | O parado vai até lá e aponta a tela com uma varetinha |
| Um martelando e outro parado | O parado segura a ponta da bancada |
| Um ficou tonto e outro está parado | O parado vem dar tapinhas, com um coraçãozinho |
| Dois parados | Brindam com a cerveja |
| Um terminou e outro está parado | Às vezes, um toca-aqui |
| De tempos em tempos | Alguém troca de lugar |

Se a sessão de quem está ajudando começar a trabalhar, ele larga a cena na hora e vai para o trabalho. Com movimento reduzido no Windows e sem **Forçar animações**, eles não fazem cenas nem trocam de lugar.

## Música

Quando o Spotify está tocando, o bonequinho põe o fone de ouvido e passa a balançar no ritmo, soltando notinhas. Ele continua fazendo o que o Claude Code mandar, só que dançando.

- **Placa "EI!" e tonto:** ele fica de fone, mas não dança, para o aviso continuar claro.
- **Ao pausar:** ele para de dançar na hora e tira o fone depois de 5 s sem música. Trocar de faixa não faz o fone piscar.
- **Ritmo:** é fixo, 120 batidas por minuto. Nem o Windows nem o Spotify informam o ritmo real da música.
- **Movimento reduzido no Windows:** ele põe o fone, mas só dança com **Forçar animações** ligado.

Como funciona: o widget lê a central de mídia do Windows, a mesma que mostra a música no controle de volume. Não precisa de login no Spotify e funciona com o app do Spotify para Windows. Para desligar, desmarque **Reagir à música** na bandeja.

Em reunião no Teams, a música dá lugar à reunião (veja abaixo).

## Reunião

Quando você entra numa reunião do Teams, o widget mostra que você está "no ar":

- **Luz "no ar":** uma bolinha vermelha pulsa no canto de cima do card. Passe o mouse para ver "Em reunião no Teams", com "· câmera ligada" quando for o caso. Ela aparece também no modo compacto e com **Esconder boneco**.
- **Headset:** os bonecos trocam o fone de música por um headset com microfone. Quando seguram algo na frente do rosto (livro, notebook, caixa), a haste do microfone passa por trás.
- **Webcam:** uma webcam cai no canto esquerdo do card, quica e fica presa na borda. Com a câmera ligada, o obturador abre e o LED vermelho acende. Com a câmera desligada, o obturador fica fechado. No fim da reunião, ela sai pulando para cima.

Detalhes:

- **Reunião vence a música:** em reunião não tem fone de música, dança nem notinhas. Se o Spotify continuar tocando quando a reunião acabar, o headset sai, o fone volta e a dança recomeça.
- **Quando conta como reunião:** com o microfone ou a câmera do Teams abertos. Entrar é na hora. Sair só acontece 5 s depois de os dois fecharem, para não piscar entre uma chamada e outra.
- **Chamada de teste:** a chamada de teste do Teams abre o microfone, então também conta como reunião.
- **Microfone mudo:** ainda não foi conferido se o Teams mantém o microfone aberto quando você está no mudo. Se ele fechar o microfone, mudo e com a câmera desligada parece "fora de reunião", depois de 5 s.
- **Abrir no meio da reunião:** a luz, o headset e a webcam já aparecem no lugar, sem animação de entrada.
- **Movimento reduzido no Windows:** a luz não pulsa e a webcam aparece e some sem cair, a não ser com **Forçar animações** ligado.

Como funciona: o widget olha, a cada segundo, o mesmo registro do Windows que acende o ícone de "microfone em uso" na barra de tarefas. Desse registro, lê só se o microfone e a câmera do Teams estão abertos. Funciona com o Teams novo (o da Microsoft Store). Para desligar, desmarque **Reagir a reuniões** na bandeja.

## Modo barra de tarefas

Marque **Modo barra de tarefas** na bandeja e o widget vira uma faixa fina em cima da barra de tarefas do Windows. Cabe tudo nela:

- **Pílula de uso:** "5h" é a sessão atual e "7d" é a semana. Passe o mouse numa linha para ver a porcentagem, quando reseta e a conta. A luz "no ar" da reunião aparece no canto da pílula.
- **Bonecos:** ficam lado a lado perto da pílula, cada um com a animação do que a sessão dele está fazendo. Parado, ele aparece na cadeira de praia. O fone, o headset e a dança continuam. Aqui não há cenas a dois.
- **Passeios:** de vez em quando um boneco, mesmo sozinho, sai do lugar. Ele sobe na pílula e anda em cima das barras, senta na beirada dela um pouco, troca de lado ou troca de lugar com o vizinho. Quando alguém sai ou chega, os outros se ajeitam andando, sempre juntos e a partir da pílula. Com movimento reduzido no Windows e sem **Forçar animações**, ninguém passeia.
- **Acima da barra:** para os bonecos subirem na pílula, a faixa passa alguns pixels acima da barra de tarefas. Essa parte é transparente e deixa o clique passar. Com a barra de tarefas no alto da tela (Windows 10), eles trocam de lado passando na frente da pílula.
- **Posição:** começa colada à esquerda da área de notificação. Com o click-through desligado, arraste a pílula para os lados até um espaço livre da barra. A faixa não sai da barra de tarefas, e a posição da pílula fica salva. Com **Travar posição**, não arrasta.
- **Tamanho:** os bonecos usam a maior escala nítida que cabe na barra: 1× com a tela em 100% e 125%, 2× de 150% a 200%. Se a barra for baixa demais (ícones pequenos no Windows 10), fica só a pílula.
- **Esconder boneco** deixa só a pílula. Desmarcar o modo devolve o widget ao lugar de antes.

O Windows 11 não deixa pôr nada dentro da barra de tarefas, então a faixa é uma janela própria, por cima dela. Isso traz algumas limitações:

- **Clique na barra de tarefas:** ela vem para a frente e cobre a faixa, que volta para cima em até meio segundo.
- **Tela cheia:** com um vídeo, jogo ou apresentação em tela cheia, a barra de tarefas some, e a faixa some junto. Ela volta quando a tela cheia acaba. Se a tela cheia for em outro monitor, a faixa também some.
- **Ícones dos apps:** o widget não sabe onde eles acabam. Numa barra cheia, os bonecos podem ficar na frente de ícones, dos dois lados da pílula (o clique passa para o ícone). Arraste a faixa ou esconda os bonecos.
- **Vários monitores:** a faixa fica na barra de tarefas do monitor principal.
- **Ocultar automaticamente, ou barra na vertical (Windows 10):** a faixa fica na borda de baixo da tela, por cima das janelas.
- **Painel de debug** (`Ctrl+Shift+D`): só abre no modo normal.

## Uso do plano

O card consulta o uso a cada 90 segundos. As barras ficam vermelhas acima de 80%.

Quando a consulta falha, o card avisa:

| Aviso | O que fazer |
|---|---|
| Sem login do Claude Code | Entre no Claude Code |
| Login expirado | Abra o Claude Code; ele renova o login e o card volta sozinho |
| Sem conexão com o Claude | Nada: o widget tenta de novo, cada vez mais espaçado, até 15 min |

Se já havia dados, eles continuam na tela, com uma nota laranja dizendo de quando são.

## Privacidade e segurança

- O token de login é lido do `.credentials.json` da conta escolhida (por exemplo, `%USERPROFILE%\.claude\.credentials.json`) a cada consulta. Ele nunca é renovado pelo widget (quem renova é o Claude Code), nunca é gravado em log e só vai para `api.anthropic.com`. O widget não lê o token das outras contas.
- O hook manda ao widget só o nome do evento, o id da sessão, o nome da ferramenta e a pasta da conta (a que está no comando do hook). Nunca manda o conteúdo dos arquivos ou dos comandos.
- O hook sempre sai com código 0, não escreve nada na saída e desiste em meio segundo se o widget estiver fechado. Ele nunca atrapalha o Claude Code.
- Da música, o widget lê só se o Spotify está tocando ou pausado. O nome da música não é lido, guardado nem enviado.
- Da reunião, o widget lê só se o Teams está com o microfone ou a câmera abertos, a partir dos horários de uso que o próprio Windows registra. O nome da reunião, os participantes, o áudio e o vídeo não são lidos, guardados nem enviados.
- No modo barra de tarefas, o widget pergunta ao Windows se algum app está em tela cheia, para esconder a faixa junto com a barra. Não lê qual app é.
- Essas leituras rodam num único processo PowerShell, que fecha junto com o widget. Nada disso sai do computador.
- O servidor de eventos escuta só em `127.0.0.1:4747`. Recusa:
  - pedidos vindos de páginas da web (cabeçalho `Origin`);
  - `Host` diferente de localhost;
  - corpo que não seja JSON;
  - corpo maior que 4 KB.
- A janela roda com `contextIsolation`, sem `nodeIntegration`, e fala com o processo principal só por IPC tipado.

## Desinstalar

1. Desmarque **Integração com o Claude Code** na bandeja. Isso tira o hook de todas as contas que o widget acha.
2. Desinstale pelo Windows (Configurações → Aplicativos) ou apague o `.exe` portátil.

Se você esquecer o passo 1, nada quebra: o hook não acha o widget e sai em silêncio. Para limpar mesmo assim, apague as entradas com `buddy-hook.js` do `settings.json` de cada conta. Se tiver o repositório, rode `npm run hooks:uninstall -- <pasta da conta>` para cada uma.

## Desenvolvimento

```bash
npm install
npm run dev          # abre o widget com recarga automática
npm run dev:mock     # uso inventado; até 3 sessões passando por todos os estados; liga/desliga a música e a reunião
npm test             # testes (Vitest)
npm run typecheck
npm run dist         # gera o instalador e o portátil em dist/ (sem publicar)
```

Para lançar uma versão:

1. Suba o `version` no `package.json` e faça commit.
2. `git tag vX.Y.Z` e `git push --tags`.
3. O workflow `Release` (GitHub Actions) roda o typecheck e os testes, gera os executáveis e cria o release como **rascunho**. Confira em Releases. Dá para baixar o instalador do rascunho e testar.
4. Publique o rascunho. A partir daí, os apps instalados encontram a versão.

A tag precisa bater com o `version` do `package.json`, senão o workflow para.

Atalhos e comandos úteis:

- **Painel de debug:** `Ctrl+Shift+D` com o widget em foco, no modo normal. Força o estado do primeiro bonequinho e a quantidade de bonecos (1 a 3), e dispara cada cena na hora (**ajudar**, **segurar**, **tapinha**, **brinde**, **toca-aqui**, **trocar**). O botão **música** simula o Spotify tocando. **reunião** simula uma reunião no Teams, e **câmera** liga e desliga a câmera dela.
- **Hooks apontando para o repositório:** `npm run hooks:install [-- pasta da conta]` e `npm run hooks:uninstall [-- pasta da conta]`. Ficam no lugar dos hooks do app, e vice-versa.
- **Testar o hook à mão:**
  ```bash
  echo '{"hook_event_name":"PreToolUse","session_id":"teste","tool_name":"Edit"}' | node hooks/buddy-hook.js
  ```
- **Outra porta:** a variável `BUDDY_PORT` muda a porta que o hook usa.

### Estrutura

| Pasta | Conteúdo |
|---|---|
| `src/main` | Janela, bandeja, servidor de eventos, consulta de uso, leitura do Spotify e do Teams, integração com os hooks |
| `src/preload` | Ponte IPC tipada (`window.buddy`) |
| `src/renderer` | Card de uso, bonequinhos, palco (onde cada um fica e as cenas a dois), mundo onde eles andam, webcam da reunião, faixa da barra de tarefas, painel de debug |
| `src/shared` | Tipos e regras de sessão, contas, música, reunião e barra de tarefas, usados pelo main, pelo renderer e pelos testes |
| `hooks/buddy-hook.js` | O hook que o Claude Code executa |
| `scripts/hooks.mjs` | Merge idempotente no `settings.json`, usado pelo npm e pelo app |

## Trocar os sprites

Cada estado tem um arquivo em `src/renderer/src/sprites/<estado>.ts` que exporta um `Animation`:

```ts
interface Animation {
  fps: number         // velocidade
  frameCount: number  // 4 a 8 nos loops
  originX: number     // coluna do centro do personagem (ele pisa aí)
  draw(ctx: CanvasRenderingContext2D, frame: number, tint?: number): void // desenha num espaço 32x32
}
```

O canvas já vem escalado para 32×32 pixels de arte e sem suavização. Para trocar um estado, mude o arquivo dele. O registro fica em `sprites/index.ts` (`ANIMATIONS`).

`tint` é a cor do boneco (0 a 2). No desenho em texto, as cores `o` e `O` são o corpo e mudam de tom em cada boneco (`TINTS` em `draw.ts`), então não use essas duas em objetos.

**Desenho em texto.** A arte atual é desenhada assim: cada caractere é uma cor da paleta de `draw.ts`, e `.` é transparente. As peças do corpo ficam em `parts.ts`:

```ts
export const meuEstado = fromMatrices({
  fps: 4,
  originX: STAND_ORIGIN,
  frames: [compose(...standing(), { px: ['ww', 'ww'], x: 20, y: 10 })]
})
```

**Spritesheet PNG.** Também dá para usar uma imagem com os quadros lado a lado, 32 px cada:

```ts
import sheetUrl from './meu-estado.png'

const sheet = new Image()
sheet.src = sheetUrl

export const meuEstado: Animation = {
  fps: 6,
  frameCount: 6,
  originX: 16,
  draw: (ctx, frame) => ctx.drawImage(sheet, frame * 32, 0, 32, 32, 0, 0, 32, 32)
}
```

O fone da música e o headset da reunião são desenhados por cima, a partir da cabeça (`head`). O `fromMatrices` acha a cabeça pela fita do chapéu e sabe o que é objeto (`covers`), para a haste do microfone passar por trás do que o boneco segura. Numa spritesheet, implemente `head` e `covers` à mão.

Os testes em `sprites/sprites.test.ts` conferem o número de quadros. O `sprites/headset.test.ts` confere, em todos os quadros, que o headset cabe no quadro e que o microfone fica no rosto ou atrás de um objeto. As transições (levantar da cadeira) ficam em `TRANSITIONS`, com 1 ou 2 quadros. As cenas a dois ficam em `sprites/scenes.ts`: olham para a direita, e o boneco da direita usa o mesmo desenho espelhado.
