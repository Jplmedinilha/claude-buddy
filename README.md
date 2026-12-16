# Claude Buddy

Widget flutuante para Windows que mostra o uso do seu plano do Claude (sessão de 5 h e semana) e tem bonequinhos em pixel art, um por sessão, que reagem ao que o Claude Code está fazendo.

## Requisitos

- Windows 10 ou 11.
- Claude Code instalado e com login feito. O widget lê o login dele, então não precisa de chave de API.
- [Node.js](https://nodejs.org) no PATH, para o bonequinho reagir ao Claude Code. O hook roda com `node`. Sem ele, o card de uso funciona, mas o bonequinho fica sempre na cadeira.

## Instalar

Rode `npm run dist` (veja [Desenvolvimento](#desenvolvimento)). Em `dist/` saem dois arquivos:

| Arquivo | Para quê |
|---|---|
| `Claude-Buddy-<versão>-setup.exe` | Instala para o seu usuário, com atalho no menu Iniciar e desinstalador |
| `Claude-Buddy-<versão>-portable.exe` | Roda sem instalar; dá para levar num pendrive |

Os executáveis não são assinados, então o Windows SmartScreen pode avisar na primeira vez. Clique em **Mais informações** e depois em **Executar assim mesmo**.

## Ligar o bonequinho ao Claude Code

Clique com o botão direito no ícone do Claude Buddy na bandeja e marque **Integração com o Claude Code**.

O app copia o hook para a pasta de dados dele (`%APPDATA%\claude-buddy\buddy-hook.js`) e o registra em `%USERPROFILE%\.claude\settings.json`:

- Antes de gravar, faz um backup ao lado do arquivo (`settings.json.buddy-backup-<data>`).
- Hooks de outras ferramentas ficam como estavam.
- Marcar de novo não duplica nada.

Sessões do Claude Code que já estavam abertas precisam ser reiniciadas. Para conferir, use `/hooks` dentro do Claude Code.

Se a integração já estava ligada numa versão anterior, desmarque e marque o item de novo. Assim o bonequinho de cada sessão aparece logo que você abre o Claude Code, e não só no primeiro pedido.

Desmarcar o item remove só os hooks do Claude Buddy.

## Bandeja

| Item | O que faz |
|---|---|
| Travar posição | Impede arrastar o widget sem querer |
| Modo click-through | Os cliques atravessam o widget e vão para a janela de baixo |
| Modo compacto | Card menor, só com as duas barras. Passe o mouse numa barra para ver a porcentagem e quando reseta |
| Esconder boneco | Some os bonecos, as cadeiras, o cooler e a webcam. Fica só o card (com a luz "no ar", se estiver em reunião), e a leitura de música para |
| Opacidade | 100%, 80% ou 60% |
| Forçar animações | Anda e pula mesmo com "Efeitos de animação" desligado no Windows |
| Reagir à música | Fone e dança quando o Spotify está tocando (veja abaixo) |
| Reagir a reuniões | Luz "no ar", headset e webcam quando o Teams está em reunião (veja abaixo) |
| Iniciar com o Windows | Abre junto com o Windows (também na versão portátil) |
| Integração com o Claude Code | Liga ou desliga os hooks (veja acima) |
| Atualizar agora | Consulta o uso na hora |
| Sair | Fecha o widget |

Para mover o widget, arraste o card. A posição fica salva.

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

- O token de login é lido de `%USERPROFILE%\.claude\.credentials.json` a cada consulta. Ele nunca é renovado pelo widget (quem renova é o Claude Code), nunca é gravado em log e só vai para `api.anthropic.com`.
- O hook manda ao widget só o nome do evento, o id da sessão e o nome da ferramenta. Nunca manda o conteúdo dos arquivos ou dos comandos.
- O hook sempre sai com código 0, não escreve nada na saída e desiste em meio segundo se o widget estiver fechado. Ele nunca atrapalha o Claude Code.
- Da música, o widget lê só se o Spotify está tocando ou pausado. O nome da música não é lido, guardado nem enviado.
- Da reunião, o widget lê só se o Teams está com o microfone ou a câmera abertos, a partir dos horários de uso que o próprio Windows registra. O nome da reunião, os participantes, o áudio e o vídeo não são lidos, guardados nem enviados.
- As duas leituras rodam num único processo PowerShell, que fecha junto com o widget. Nada disso sai do computador.
- O servidor de eventos escuta só em `127.0.0.1:4747`. Recusa:
  - pedidos vindos de páginas da web (cabeçalho `Origin`);
  - `Host` diferente de localhost;
  - corpo que não seja JSON;
  - corpo maior que 4 KB.
- A janela roda com `contextIsolation`, sem `nodeIntegration`, e fala com o processo principal só por IPC tipado.

## Desinstalar

1. Desmarque **Integração com o Claude Code** na bandeja.
2. Desinstale pelo Windows (Configurações → Aplicativos) ou apague o `.exe` portátil.

Se você esquecer o passo 1, nada quebra: o hook não acha o widget e sai em silêncio. Para limpar mesmo assim, apague as entradas com `buddy-hook.js` do `settings.json`. Se tiver o repositório, rode `npm run hooks:uninstall`.

## Desenvolvimento

```bash
npm install
npm run dev          # abre o widget com recarga automática
npm run dev:mock     # uso inventado; até 3 sessões passando por todos os estados; liga/desliga a música e a reunião
npm test             # testes (Vitest)
npm run typecheck
npm run dist         # gera o instalador e o portátil em dist/
```

Atalhos e comandos úteis:

- **Painel de debug:** `Ctrl+Shift+D` com o widget em foco. Força o estado do primeiro bonequinho e a quantidade de bonecos (1 a 3), e dispara cada cena na hora (**ajudar**, **segurar**, **tapinha**, **brinde**, **toca-aqui**, **trocar**). O botão **música** simula o Spotify tocando. **reunião** simula uma reunião no Teams, e **câmera** liga e desliga a câmera dela.
- **Hooks apontando para o repositório:** `npm run hooks:install` e `npm run hooks:uninstall`. Ficam no lugar dos hooks do app, e vice-versa.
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
| `src/renderer` | Card de uso, bonequinhos, palco (onde cada um fica e as cenas a dois), mundo onde eles andam, webcam da reunião, painel de debug |
| `src/shared` | Tipos e regras de sessão, música e reunião, usados pelo main, pelo renderer e pelos testes |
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
