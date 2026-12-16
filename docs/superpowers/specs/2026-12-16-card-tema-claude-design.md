# Card no tema do Claude + bonequinho em volta do card

**Por quê:** o widget deve parecer parte do Claude, e o bonequinho dá vida a ele sem roubar espaço dos números.

## Decidido com o usuário
- Card só com o uso, no formato do app do Claude: "Sessão atual" e "Esta semana". Cada linha tem título, horário do reset, barra com marquinha de "agora" + legenda ("Agora: 22 min de 5 h" / "Agora: dia 2 de 7") e % à direita.
- Tema: preto, cinza e laranja (`#1F1E1D`, `#3D3D3A`, `#A6A39A`, `#FAF9F5`, `#D97757`).
- Bonequinho laranja, mas com silhueta original (redondo, chapéu de palha, óculos escuros), para não imitar o mascote do Claude Code.
- Barra laranja; vermelha (`#E0483E`) acima de 80%. Substitui o verde/amarelo/vermelho da especificação original.
- Abordagem (a): o bonequinho anda numa área transparente em volta do card, na mesma janela. A (b), janela própria andando pela tela toda, foi descartada por agora (multi-monitor, voltar para o card, arrasto).
- "Mais vida" para o bonequinho fica para depois.
- "Forçar animações" na bandeja: ligado, ele anda e pula mesmo com os efeitos de animação do Windows desligados (`prefers-reduced-motion`). Desligado por padrão.
- A cadeira de praia fica encostada no canto direito do card, podendo cobrir um pouco o %.
- A cadeira e o guarda-sol são fixos: ficam no lugar (vazios) enquanto ele trabalha.
- Um cooler fica ao lado da cadeira. Ao chegar no idle, ele pega uma cerveja do cooler e fica com ela na mão.

## Minhas decisões
- Janela de 560×250, transparente. O card (360×104) fica embaixo, a partir de x=100. Dois "chãos": a borda de cima do card e a base da janela, ao lado direito do card.
- Idle: cadeira de praia no chão, à direita do card. Estados de trabalho: em pé em cima do card. Entre os dois chãos, ele anda até a beirada e pula.
- Cliques na área transparente passam para as janelas de trás. A janela só captura o mouse quando ele está sobre o card ou o painel de debug.
- Arrasto manual: a alça do card avisa o main, que segue o cursor. Uma região `-webkit-app-region: drag` não emite eventos de mouse, e isso quebraria o click-through.
- Cada `Animation` declara `originX` (o centro do personagem no frame), para ele não "pular" ao trocar de animação.
- Com `prefers-reduced-motion`, ele não anda: aparece direto no destino.
- Cerveja: long neck verde com rótulo branco (a garrafa âmbar sumia contra o corpo laranja). Cooler azul com gelo e gargalos à mostra.
- Pegar a cerveja é uma animação de entrada (`grab`) tocada uma vez antes do loop do `idle` (`poseAt` em `sprites/index.ts`). O mesmo mecanismo serve para as transições de levantar/sentar da etapa 5.
- Ao sair para trabalhar, a cerveja some da mão; o cooler mostra uma garrafa a mais até ele pegá-la de novo.
