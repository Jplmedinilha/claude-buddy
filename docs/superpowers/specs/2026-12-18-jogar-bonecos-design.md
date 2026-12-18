# Jogar os bonecos pela tela: design

Aprovado em 2026-12-18 (janelas e barra).

## Intenção
Segurar um bonequinho e jogá-lo para qualquer monitor. Ele cai, fica tonto, depois bravo, e volta a pé para o lugar dele, andando pelas janelas abertas e pela barra de tarefas. É pela graça: precisa parecer vivo e não atrapalhar o trabalho.

## Objetivos
- **Segurar:** apertar e mover 4 px ou mais. Ele se debate, pendurado no cursor. Clique curto continua com o pulinho e o coração.
- **Jogar:** ele voa com a velocidade do mouse nos últimos 100 ms, quica nas bordas e passa de um monitor para outro. Solto sem força, só cai.
- **Cair:** para no topo da primeira janela embaixo dele ou no chão do monitor (topo da barra de tarefas; borda de baixo da tela quando o monitor não tem barra).
- **Reagir:** tonto por 1,5 s; bravo por 2 s (rosto vermelho, fumacinha, pé batendo).
- **Voltar:** andando bravo na direção do lugar dele. Na ponta da janela, cai para a de baixo ou para o chão. Entre monitores de alturas diferentes, pula. Embaixo do lugar dele, pula para lá. Quanto mais longe, mais rápido: a caminhada leva no máximo 8 s.
- **Janela que some ou muda de lugar** com ele em cima: ele cai.
- **Claude precisando de atenção (`waving`):** ele pula direto para o lugar e acena. Se ainda estiver na mão, pula quando for solto.
- **Vários ao mesmo tempo** (pedido do usuário depois do primeiro teste): dá para jogar outro boneco com um ainda voltando. Cada um tem a própria janelinha.
- Vale no widget solto e no modo barra de tarefas, com "Reagir ao clique" ligado e o click-through desligado.
- Movimento reduzido (sem "Forçar animações"): ao soltar, ele reaparece no lugar.

## Não objetivos
- Pegar de novo no caminho: fora do lugar, os cliques passam por ele.
- Subir do chão para uma janela: ele só desce.
- Fone, headset, chapéu de festa e outras camadas durante o voo. Voltam quando ele chega.
- Preferência nova: usa "Reagir ao clique".

## Restrições
- Das janelas, só posição e tamanho. Nunca título, programa ou conteúdo. Só entre agarrar e chegar, nada é guardado nem logado.
- Sem código nativo, sem dependência nova, sem `Add-Type`.
- Nada roda com os bonecos no lugar: nem timer, nem janela extra depois de 60 s.

## Abordagens
- **(a) Uma janelinha transparente que segue o boneco (escolhida).** O main calcula a posição a cada 16 ms e move a janela, como já faz no arrasto do card. Pouca memória e atravessa monitores. Custo: a troca entre monitores de escalas diferentes precisa de teste manual.
- (b) Uma janela transparente do tamanho de cada monitor. O movimento fica todo no canvas, mas gasta muito mais memória de vídeo e cobre a tela inteira, com risco em jogos e vídeos.
- (c) Esticar a janela do widget por todos os monitores. Não cria janela, mas mexe em toda a lógica de posição e quebra com escalas diferentes.

Leitura das janelas: abrir um PowerShell só para isso leva de 3 a 4 s nesta máquina (medido), tarde demais para a queda. Por isso o processo que já lê música, reunião e tela cheia aceita `windows 1` e `windows 0` pela entrada padrão e responde em milissegundos (leitura: ~25 ms).

## Decisões do como
- **O palco não sabe de nada.** O boneco continua existindo (invisível) no widget e informa onde estão os pés dele: esse é o alvo da volta. Se o estado mudar no caminho, o alvo muda junto.
- **Toda a física e o caminho ficam em `shared/flight.ts`**, pura, com o tempo injetado. `main/flight.ts` só move a janela.
- **Telhado** é o trecho do topo de uma janela que nenhuma janela da frente cobre. Precisa de 60 DIP de largura e 60 DIP livres acima e abaixo. Janela maximizada não dá telhado.
- **Nunca fica preso:** sem caminho, com o monitor desconectado ou depois de 15 s de volta, ele pula direto para o lugar.
- O voo acaba na hora se o boneco sair do widget (sessão encerrada, bonecos escondidos, troca de modo) ou se o widget sumir.
