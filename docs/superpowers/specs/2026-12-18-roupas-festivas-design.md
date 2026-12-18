# Roupas festivas e navegação das configurações: design

Roupas e provador aprovados em 2026-12-18. Datas editáveis e navegação pedidas no mesmo dia, aguardando aprovação.

## Intenção
Na época de cada festa, os bonecos se vestem a caráter. É pela graça, como o chapéu de sexta: não avisa nada nem atrapalha o trabalho. Precisa sair antes do Natal.

## Objetivos

| Festa (`FestiveKind`) | Quando, de início (data local) | Roupa |
|---|---|---|
| Natal (`christmas`) | 1 a 25 de dezembro | gorro e cachecol |
| Ano Novo (`newYear`) | 26 de dezembro a 1 de janeiro | cartola, paletó e gravata dourada |
| Carnaval (`carnival`) | sexta a terça de Carnaval (Páscoa −51 a −47 dias) | plumas e colar |
| Páscoa (`easter`) | segunda ao domingo de Páscoa (−6 a 0 dias) | orelhas de coelho e laço |
| Festa Junina (`junina`) | junho inteiro | chapéu desfiado e camisa xadrez |
| Halloween (`halloween`) | 24 a 31 de outubro | chapéu de bruxa e capa |

![As seis roupas na cadeira, andando, digitando, comemorando (coração), com fone, com headset e lendo](2026-12-18-roupas-festivas.png)

- **Configurações:** página "Roupas festivas" com a chave geral (ligada de início) e, por festa, uma chave, o começo e o fim.
- **Datas editáveis**, como no expediente: dois campos de data por festa, com o calendário do Windows. Valem todo ano. "Restaurar datas" volta às da tabela e só aparece quando alguma mudou.
- **Navegação das configurações:** um menu à esquerda mostra uma página por vez, no lugar da rolagem única.
- **Provador:** na mesma seção, a pessoa escolhe uma festa e vê todas as animações se mexendo com a roupa. Funciona com a chave geral desligada e em qualquer data.
- **Onde aparece:** widget normal, compacto e barra de tarefas, junto com fone, headset, suor, olheiras, lanterna, "z" e coração.
- **Sexta-feira:** com roupa festiva, o chapéu de festa não aparece. Já vale neste ano: 25/12/2026 é sexta.
- **Painel de debug:** força a roupa de cada festa no widget.

## Não objetivos
- Roupas e festas criadas pela pessoa, e feriados de outros países.
- Roupa diferente para cada boneco: todos vestem a mesma.
- Cenário de festa (árvore, abóbora, neve).
- Fone e chapéu de sexta durante o voo do "jogar bonecos". A roupa da festa vai junto (mudou em 18/12, depois do teste no app: sem ela, parecia defeito).

## Restrições
- **Preferência à parte (`Settings.festive`), fora de `life`.** `parseLife` recusa o objeto inteiro quando falta um campo. Uma chave nova ali devolveria ao padrão as escolhas de todo mundo que já usa o app.
- A roupa não cobre os óculos nem a boca, fica nas colunas da aba do chapéu (2 a 13) e não usa `o`/`O`, que mudam de tom em cada boneco.
- Nada de timer novo no widget: a festa sai do relógio de 30 s do `App`. O provador só tem timer enquanto está aberto.
- Com movimento reduzido (sem "Forçar animações"), o provador fica parado no primeiro quadro.
- Festa com começo depois do fim, com mais de 60 dias ou com campo vazio não é salva: a tela mostra o erro e guarda o que a pessoa digitou.
- Nenhum aviso pode sumir por estar em outra página das configurações.
- Textos em português e inglês.

## Abordagens
- **(a) Camada por cima, presa à cabeça (escolhida).** É como o chapéu de sexta e o fone: uma peça de chapéu e uma de corpo por festa, válidas em toda animação, inclusive nas futuras. Custo: digitando e carregando caixa, só o chapéu aparece, porque o objeto tapa o corpo.
- (b) Redesenhar as animações com cada roupa. Daria caimento próprio a cada pose, mas são 140 quadros vezes 6 festas, e cada animação nova custaria mais 6.
- (c) Trocar só as cores do corpo (`TINTS`). Barato, mas não vira roupa e tira a cor que identifica cada sessão.

Provador: a alternativa era um botão "Testar" que vestia os bonecos do widget por alguns segundos. Ela só mostraria a animação do momento.

Navegação: a alternativa eram seções que abrem e fecham na mesma coluna. Ela mantém a rolagem e exige abrir várias para achar algo. Um menu mostra tudo que existe de uma vez e deixa cada página curta.

## Navegação das configurações

**O problema:** hoje são 7 seções numa coluna só. "Bonecos" tem cerca de 14 linhas, e as roupas somariam mais 8. Quem não sabe o nome do que procura precisa rolar tudo.

```
┌──────────────────┬──────────────────────────────────────────┐
│ Configurações    │ [ Pesquisar configurações (Ctrl+F)     ] │
│                  │                                          │
│  Geral           │ ROUPAS FESTIVAS                          │
│  Widget          │ Vestir os bonecos nas festas       [ on ]│
│  Bonecos         │ Natal       01/12/2026 a 25/12/2026 [on] │
│ ▌Roupas festivas │ Ano Novo    26/12/2026 a 01/01/2027 [on] │
│  Expediente      │ Carnaval    05/02/2027 a 09/02/2027 [on] │
│  Claude Code     │   Acompanha a Páscoa: muda todo ano.     │
│  Segurança     ⚠ │ …                                        │
│  Versões       ● │ Provador    [ Natal ▾ ]  [ Abrir ]       │
└──────────────────┴──────────────────────────────────────────┘
```

- **Oito páginas:** as sete de hoje, com os mesmos nomes, mais "Roupas festivas". "Bonecos" se divide em dois blocos na mesma página: "Bonecos" e "Rotina dos bonecos" (videogame, chapéu, suor, cochilo, alongamento, clique).
- **Busca:** continua valendo para tudo. Com texto, mostra os resultados de todas as páginas, cada um com o título da sua. Escolher uma página limpa a busca.
- **Avisos visíveis no menu:** "Segurança" ganha ⚠ quando falta o filtro numa conta ou não há tipo marcado. "Versões" ganha um ponto quando há versão para instalar ou baixar. O leitor de tela ouve o motivo.
- **Abre em "Geral"**, ou em "Versões" quando há novidades para mostrar depois de atualizar.
- **Nada se perde ao trocar de página:** as páginas continuam montadas, só escondidas. Um horário inválido ainda não salvo, o texto em teste e o resultado do "Procurar agora" ficam lá. O provador para de animar enquanto está escondido.
- **Janela:** passa de 560×720 para 760×720, com mínimo de 640×420, para o menu caber ao lado.

**Como saber se deu certo:** pedir a alguém que "mude a data do Halloween" e "faça os bonecos pararem de cochilar", sem dizer onde fica. Sucesso é achar sem rolar por páginas erradas e sem ajuda.

## Decisões do como
- **Festas fixas guardam dia e mês** (`'12-01'`), e a virada do ano é entendida quando o fim vem antes do começo. O campo mostra o ano da próxima vez que a festa acontece, e o ano digitado é ignorado.
- **Carnaval e Páscoa guardam a distância até o domingo de Páscoa.** A pessoa vê e muda as datas reais. Quem começa o Carnaval quatro dias antes em 2027 terá os mesmos quatro dias em 2028, já nas datas certas.
- **Duas festas no mesmo dia:** vale a que começou por último. Esticar o Natal até 31/12 não apaga o Ano Novo.
- **Ordem do desenho:** a peça de corpo vem logo depois do corpo, por trás do que ele segura. O chapéu vem depois do fone ou do headset. A lanterna passa a ser desenhada depois do chapéu, senão a aba a esconde.
- **Coração:** sobe conforme a altura do chapéu.
- **Espaço em cima da pílula:** a janela da faixa reserva 18 pixels de arte acima da pílula (`ROOF_ART`). Andando ali com o chapéu mais alto, o boneco precisa de 23 (22 mais 1 do balanço da música). O valor sobe para 23, o que também conserta o chapéu de sexta, cortado ali hoje. No alto do pulo para a pílula, a ponta do chapéu ainda pode ser cortada por um instante.
- **A preferência guarda só o que a pessoa mudou:** as festas desligadas (`off`) e as datas alteradas (`dates`). Assim, uma festa que surgir numa versão futura já vem ligada e com a data dela.
- **A arte foi conferida:** as seis roupas foram desenhadas com o código do app em todos os quadros, sem corte na borda de 32×32, inclusive com o coração.
