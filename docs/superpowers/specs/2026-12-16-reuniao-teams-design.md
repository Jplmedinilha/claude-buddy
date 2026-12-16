# Reunião no Teams: design

## Intenção
Quando o usuário entra numa reunião do Teams, o widget mostra que ele está "no ar". Tem uma luz vermelha no card, os bonequinhos trocam o fone de música por um headset com microfone e uma webcam aparece presa no card. Quando a reunião acaba, tudo volta como estava, inclusive a música.

## Objetivos
- **Luz "no ar":** uma bolinha vermelha no canto superior esquerdo do card, feita em HTML/CSS.
  - Pulsa devagar, a cada ~1,5 s, com um halo suave.
  - O tooltip e o `aria-label` dizem "Em reunião no Teams", ou "Em reunião no Teams · câmera ligada" com a câmera ligada.
  - Aparece também no modo compacto e com "Esconder boneco".
  - Com movimento reduzido no Windows e sem "Forçar animações", ela fica parada.
- **Headset com microfone:** é uma camada no canvas, posicionada pela cabeça (`head(frame)`) como o fone de música, e vale para todas as animações.
  - Entra descendo até a cabeça em 2 quadros e sai do jeito inverso.
  - A haste do microfone fica dentro do quadro 32×32 e termina sobre o corpo, perto da boca. Um teste confere isso em todos os quadros de `ANIMATIONS`.
- **Webcam no card:** fica presa na borda de cima do card, no canto esquerdo (`LEFT_RESERVE`), virada para os bonecos.
  - Com a câmera ligada, o obturador de privacidade abre e o LED vermelho acende.
  - Em reunião com a câmera desligada, o obturador fica fechado e o LED apagado.
  - Quando a reunião começa, ela cai e quica. Quando termina, sai fazendo o mesmo movimento ao contrário.
  - Some com "Esconder boneco". Nunca cobre um boneco no ponto de trabalho nem no caminho dele, no card normal e no compacto.
- **Abrir no meio da reunião:** se o app abre com uma reunião em andamento, a luz, o headset e a webcam já aparecem no lugar, sem animação de entrada.
- **Reunião tem prioridade sobre a música:** o widget mostra uma camada só, nunca as duas.
  - Em reunião não há fone de música, dança nem notinhas.
  - Se ele estava de fone, o fone sobe, sai, e o headset desce.
  - Se a reunião acaba com o Spotify ainda tocando, o headset sai, o fone volta e a dança recomeça.
- Item "Reagir a reuniões" na bandeja, ligado por padrão.
- O painel de debug ganha os botões "reunião" e "câmera". O `dev:mock` passa sozinho por sem reunião → reunião com a câmera desligada → câmera ligada → fim. Esse ciclo se alterna com o da música, para dar para ver a prioridade.

## Não objetivos
- Outros apps de reunião (Zoom, Meet no navegador, Teams clássico). Só o Teams novo (`MSTeams_8wekyb3d8bbwe`).
- Saber se o microfone está mudo, o nome da reunião, quem participa ou qualquer coisa do áudio ou do vídeo.
- Mudar o comportamento do Teams ou do Windows.

## Abordagens
- **(a) Registro do Windows (escolhida).** É o mesmo registro que alimenta o ícone de "microfone em uso" da barra de tarefas. Cada app tem uma chave em `HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\<microphone|webcam>\MSTeams_8wekyb3d8bbwe`.
  - `LastUsedTimeStop` (um FILETIME) fica em 0 enquanto o dispositivo está aberto.
  - O script lê só esses dois números (início e fim do uso) e responde "aberto" ou "fechado". Não precisa de login nem de API do Teams.
- (b) API do Teams ou Microsoft Graph: precisa de login, permissões da empresa e rede. Mostraria dados da reunião que não queremos ver.
- (c) Título da janela do Teams: frágil, muda com a versão e o idioma, e expõe o nome da reunião. Descartada por privacidade.

## Decisões de implementação
- **O mesmo processo PowerShell da música (`src/main/media.ts`).**
  - O main passa o que ligar em `BUDDY_MUSIC` e `BUDDY_MEETING` (`1` ou `0`) e reinicia o processo quando um dos dois muda.
  - O watcher roda se a música está ativa (música ligada e boneco visível) ou se "Reagir a reuniões" está ligado. Cada leitura respeita o próprio item da bandeja.
  - Com a música desligada, o script nem carrega a central de mídia do WinRT.
- **Protocolo de linhas:** além de `playing`, `paused` e `none`, o script escreve `meeting <mic> <cam>`, com `0` ou `1` em cada posição. Só escreve quando muda. `parseMeetingLine` aceita só esse formato; o resto vira `null`.
- **Consulta a cada 1 s:** o registro não avisa quando muda, pelo menos não sem `Add-Type`. A central de mídia continua sendo lida por evento. Numa volta do laço acordada só pelo relógio, o Spotify não é consultado de novo, exceto a cada 15 s como rede de segurança.
- **Registro preso:** se o Teams fechar com o microfone aberto, o `LastUsedTimeStop` pode ficar em 0. Por isso, quando o registro diz "em uso", o script confere se existe o processo `ms-teams`.
- **Quando está em reunião (decisão minha):** microfone ou câmera abertos. A regra é `inMeeting = mic || cam`, com 5 s de tolerância para sair (`MEETING_GRACE_MS`). Entrar é imediato. Microfone aberto sem câmera é o caso comum. A câmera sozinha também conta, para cobrir o caso de o Teams fechar o microfone quando ele está mudo.
- **Câmera:** `camera = inMeeting && cam`, sem tolerância. Fechar o obturador na hora é o que se espera de uma câmera.
- **Canal `buddy:meeting`:** leva `{ inMeeting, camera }`. O main manda só quando muda e reenvia no `buddy:ready`. Desligar "Reagir a reuniões" manda `{ false, false }` na hora.
- **Prioridade:** `overlayFor(music, meeting)` em `src/shared/meeting.ts` devolve `'meeting'`, `'music'` ou `'none'`. É a única regra de qual camada aparece.
- **Troca de acessório:** o acessório que sai sobe em 2 quadros (250 ms cada), e só depois o que entra desce em 2 quadros. A troca completa leva 1 s. A dança só volta quando é o fone de música que está na cabeça.
- **Headset:** arco e conchas escuros (`g` e `k`), para não confundir com o fone azul da música. A haste desce por fora da concha esquerda e vira até o microfone, ao lado da boca. Espelhado, fica do outro lado.
  - Em quatro animações um objeto fica na frente do rosto: o livro (`reading`), a tampa do notebook (`typing`), a lupa (`searching`) e a caixa (`carrying`). Em vez de um ponto de boca por animação, a haste passa por trás de tudo o que não é corpo (`Animation.covers`, calculado pelo `fromMatrices`). É o que aconteceria de verdade, e vale para animações futuras.
  - No `typing`, só a ponta da haste aparece antes da tampa do notebook. O teste exige pelo menos 1 pixel da haste à vista em todo quadro.
- **Webcam:** desenho de 10×9 pixels de arte, com o pé apoiado na borda do card e a presilha descendo pela frente da borda. A lente fica à direita, do lado dos bonecos. Ela fica entre `card.x + 6` e `card.x + 6 + 10 unidades`, o que dá até 39 px na maior unidade (escala de 150%), dentro do canto reservado (`LEFT_RESERVE` = 44).
  - A queda leva ~0,7 s: cai com gravidade, quica 5 px e depois 2 px. A saída é a mesma curva ao contrário.
  - O obturador desliza em 2 passos de 120 ms.
  - Com movimento reduzido, ela aparece e some sem cair. O obturador anima igual ao fone, porque são só 2 quadros curtos.
- **Paleta:** ganha o vermelho `r` (`#E0483E`, o mesmo `--danger` do card), usado no LED.

## Privacidade
- Leitura: só se o microfone e a câmera do Teams estão abertos, a partir do horário de início e fim do uso que o próprio Windows guarda. O script não grava esses horários, e o app só recebe `0` ou `1`.
- Nada é lido, guardado ou mostrado sobre o nome da reunião, os participantes, o áudio ou o vídeo.
- Nada sai do computador.

## Pontos não verificados
- **Mudo:** não se sabe se o Teams mantém o microfone aberto quando ele está mudo. O usuário vai testar numa reunião de verdade, e o resultado entra no README. Se o Teams fechar o microfone no mudo, mudo e com a câmera desligada parece "fora de reunião", depois de 5 s.
- **Chamada de teste:** a chamada de teste do Teams abre o microfone, então também conta como reunião. Isso está no README.
