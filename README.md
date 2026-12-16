# Claude Buddy

Widget flutuante para Windows que mostra o uso do seu plano do Claude (sessão de 5 h e semana) e tem um bonequinho em pixel art que reage ao que o Claude Code está fazendo.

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

Desmarcar o item remove só os hooks do Claude Buddy.

## Bandeja

| Item | O que faz |
|---|---|
| Travar posição | Impede arrastar o widget sem querer |
| Modo click-through | Os cliques atravessam o widget e vão para a janela de baixo |
| Modo compacto | Card menor, só com as duas barras. Passe o mouse numa barra para ver a porcentagem e quando reseta |
| Esconder boneco | Some o boneco, a cadeira e o cooler. Fica só o card, e a leitura de música para |
| Opacidade | 100%, 80% ou 60% |
| Forçar animações | Anda e pula mesmo com "Efeitos de animação" desligado no Windows |
| Reagir à música | Fone e dança quando o Spotify está tocando (veja abaixo) |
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

Com várias sessões abertas, vale a que está trabalhando e mandou o evento mais recente. Depois de 3 minutos sem eventos, a sessão conta como parada.

## Música

Quando o Spotify está tocando, o bonequinho põe o fone de ouvido e passa a balançar no ritmo, soltando notinhas. Ele continua fazendo o que o Claude Code mandar, só que dançando.

- **Placa "EI!" e tonto:** ele fica de fone, mas não dança, para o aviso continuar claro.
- **Ao pausar:** ele para de dançar na hora e tira o fone depois de 5 s sem música. Trocar de faixa não faz o fone piscar.
- **Ritmo:** é fixo, 120 batidas por minuto. Nem o Windows nem o Spotify informam o ritmo real da música.
- **Movimento reduzido no Windows:** ele põe o fone, mas só dança com **Forçar animações** ligado.

Como funciona: o widget lê a central de mídia do Windows, a mesma que mostra a música no controle de volume. Não precisa de login no Spotify e funciona com o app do Spotify para Windows. Para desligar, desmarque **Reagir à música** na bandeja.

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
- Da música, o widget lê só se o Spotify está tocando ou pausado. O nome da música não é lido, guardado nem enviado. A leitura roda num processo PowerShell que fecha junto com o widget.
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
npm run dev:mock     # uso inventado; passa por todos os estados e liga/desliga a música
npm test             # testes (Vitest)
npm run typecheck
npm run dist         # gera o instalador e o portátil em dist/
```

Atalhos e comandos úteis:

- **Painel de debug:** `Ctrl+Shift+D` com o widget em foco. Força qualquer estado do bonequinho; o botão **música** simula o Spotify tocando.
- **Hooks apontando para o repositório:** `npm run hooks:install` e `npm run hooks:uninstall`. Ficam no lugar dos hooks do app, e vice-versa.
- **Testar o hook à mão:**
  ```bash
  echo '{"hook_event_name":"PreToolUse","session_id":"teste","tool_name":"Edit"}' | node hooks/buddy-hook.js
  ```
- **Outra porta:** a variável `BUDDY_PORT` muda a porta que o hook usa.

### Estrutura

| Pasta | Conteúdo |
|---|---|
| `src/main` | Janela, bandeja, servidor de eventos, consulta de uso, integração com os hooks |
| `src/preload` | Ponte IPC tipada (`window.buddy`) |
| `src/renderer` | Card de uso, bonequinho, mundo onde ele anda, painel de debug |
| `src/shared` | Tipos e regras de sessão, usados pelo main e pelos testes |
| `hooks/buddy-hook.js` | O hook que o Claude Code executa |
| `scripts/hooks.mjs` | Merge idempotente no `settings.json`, usado pelo npm e pelo app |

## Trocar os sprites

Cada estado tem um arquivo em `src/renderer/src/sprites/<estado>.ts` que exporta um `Animation`:

```ts
interface Animation {
  fps: number         // velocidade
  frameCount: number  // 4 a 8 nos loops
  originX: number     // coluna do centro do personagem (ele pisa aí)
  draw(ctx: CanvasRenderingContext2D, frame: number): void // desenha num espaço 32x32
}
```

O canvas já vem escalado para 32×32 pixels de arte e sem suavização. Para trocar um estado, mude o arquivo dele. O registro fica em `sprites/index.ts` (`ANIMATIONS`).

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

Os testes em `sprites/sprites.test.ts` conferem o número de quadros. As transições (levantar da cadeira) ficam em `TRANSITIONS`, com 1 ou 2 quadros.
