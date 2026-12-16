# Modo barra de tarefas: design

## Objetivo

Um item na bandeja, **Modo barra de tarefas**, transforma o widget numa faixa fina presa em cima da barra de tarefas do Windows. Tudo cabe nela: os bonecos (até 3) e as duas barras de uso. Ela fica fixa ali: só desliza para os lados, não sobe para a área das janelas.

## É possível? O que dá e o que não dá

O Windows 11 não tem mais as "deskbands" (as barras de ferramentas que viviam dentro da barra de tarefas). Pôr a janela como filha da barra de tarefas (`SetParent` no `Shell_TrayWnd`) é frágil: o Explorer reinicia, muda de layout a cada atualização e pode travar junto. Então a faixa é uma janela própria, transparente, sempre por cima, do tamanho exato da barra de tarefas e posicionada sobre ela.

Consequências, todas documentadas no README:

- **Ordem das janelas:** clicar na barra de tarefas a traz para a frente. O widget volta para cima dela em até meio segundo.
- **Tela cheia:** a barra de tarefas some com um vídeo ou jogo em tela cheia, e a faixa some junto (o Windows avisa por `SHQueryUserNotificationState`). Se o app em tela cheia estiver em outro monitor, a faixa também some.
- **Ocultar automaticamente:** sem área reservada, a faixa fica na borda de baixo da tela, na altura padrão (48), por cima das janelas.
- **Barra na vertical ou em cima (Windows 10):** em cima funciona. Na vertical, a faixa vai para a borda de baixo, como no item anterior.
- **Vários monitores:** a faixa fica na barra de tarefas do monitor principal.
- **Onde fica:** o widget não sabe onde acabam os ícones dos apps (o Windows 11 não informa). Começa colada à esquerda da área de notificação, achada pelo ícone do próprio app na bandeja (`tray.getBounds()`, que dá a setinha dos ícones escondidos quando ele está lá). Sem isso, um palpite da largura da bandeja. O usuário arrasta para os lados até um espaço livre, e a posição fica salva. Numa barra cheia de ícones, só a pílula cabe no espaço livre, e os bonecos cobrem ícones (o clique passa para eles).

## Layout

```
┌───────────────── barra de tarefas (48 de altura) ─────────────────┐
│  ...ícones...      [boneco][boneco][boneco] ┌──────────────┐  ...│
│                                             │● 5h ▓▓▓░░ 65%│     │
│                                             │  7d ▓░░░░ 37%│     │
│                                             └──────────────┘     │
└────────────────────────────────────────────────────────────────────┘
```

- **Pílula de uso:** fundo escuro do card (legível em barra clara ou escura), duas linhas, "5h" e "7d", com a barra, a marquinha de "agora" e a porcentagem. O detalhe ("Sessão atual: 65%, reseta às 23:00 · conta .claude-my") fica no tooltip. Luz "no ar" no canto. Sem dados (sem login, login expirado, sem conexão), a pílula mostra o título do aviso.
- **Bonecos:** lado a lado, à esquerda da pílula, sem andar nem fazer cenas. Cada um mostra a animação do próprio estado. Parado, ele aparece na cadeira de praia. Fone, headset, dança e notinhas continuam iguais.
- **Escala:** a pixel art só fica nítida com um número inteiro de pixels de tela por pixel de arte. A unidade é o maior inteiro com que os 32 pixels de arte cabem na altura da barra, com 2 pixels de folga em cima e embaixo: 1 em 100% e 125%, 2 de 150% a 200%. Sem espaço nem para 1 (barra pequena do Windows 10), a faixa mostra só a pílula.
- **Esconder boneco:** só a pílula. **Modo compacto** não se aplica e fica desabilitado.

## Comportamento

- Ligar o modo: a janela vira a faixa. Desligar: volta ao lugar de antes no modo normal (posições separadas: `x`/`y` e `taskbarRight`, a borda direita da faixa, para a pílula ficar parada quando os bonecos somem).
- Arrastar: pela pílula, só na horizontal, preso à barra de tarefas. Com **Travar posição**, não arrasta.
- Mudou a resolução, a escala, a barra de tarefas ou um monitor: a faixa se reposiciona sozinha.
- Clique-através vale como no modo normal: só a pílula captura o mouse. Os bonecos deixam o clique passar para a barra de tarefas.

## Arquitetura

- `shared/taskbar.ts` (puro, testado): `findTaskbar(bounds, workArea)`, `stripLayout(height, scale, buddies)`, `trayEdge(taskbar, icon)`, `stripBounds(taskbar, width, savedRight, tray)`, `dragStrip`, `slotX(layout, i)` e `parseFullscreenLine`.
- `main/placement.ts`: posição da janela nos dois modos, arrasto preso à barra, manter por cima (a cada 500 ms) e esconder em tela cheia.
- `main/media.ts`: o mesmo PowerShell ganha `BUDDY_FULLSCREEN` e escreve `fullscreen 0|1`. Usa `DefinePInvokeMethod` (sem `Add-Type`, que chamaria o `csc.exe`).
- `WidgetPrefs.taskbar: { height } | null`: o renderer desenha a faixa (`TaskbarStrip`) no lugar do card e do palco.
- O desenho de um quadro do boneco (corpo, fone, headset, dança) sai do `Buddy.tsx` para `sprites/paint.ts`, usado pelos dois.

## Fora do escopo

- Escolher o monitor da faixa.
- Detectar os ícones da barra de tarefas para achar um espaço livre sozinho.
- Esconder o widget normal em tela cheia (comportamento atual mantido).
