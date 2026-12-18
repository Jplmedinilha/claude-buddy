# Claude Buddy

[![Download for Windows](https://img.shields.io/badge/download-Windows-0078D4)](https://github.com/Jplmedinilha/claude-buddy/releases/latest/download/Claude-Buddy-setup.exe)
[![Latest version](https://img.shields.io/github/v/release/Jplmedinilha/claude-buddy)](https://github.com/Jplmedinilha/claude-buddy/releases/latest)

**English** · [Português](#português)

A small Windows widget that shows your Claude plan usage (5-hour session and week) and has pixel-art buddies, one per Claude Code session, that react to what Claude Code is doing.

## Install

1. Download **[Claude-Buddy-setup.exe](https://github.com/Jplmedinilha/claude-buddy/releases/latest/download/Claude-Buddy-setup.exe)** and run it. It installs for your user only and doesn't ask for admin rights.
   No install? Use [Claude-Buddy-portable.exe](https://github.com/Jplmedinilha/claude-buddy/releases/latest/download/Claude-Buddy-portable.exe).
2. If Windows SmartScreen warns you (the app isn't signed): **More info → Run anyway**.
3. Click the yellow **⚠** warning on the widget and choose **Turn on**, so the buddies can follow Claude Code.

You need Windows 10 or 11, Claude Code signed in, and [Node.js](https://nodejs.org) (the hook runs with `node`).

## Use

Right-click the Claude Buddy icon in the tray for the quick toggles (lock, click-through, compact, taskbar mode, hide buddy) and **Language**. Everything else is in **Settings…** (or double-click the icon). Pick a section in the menu on the left, or type in the search box at the top (or press Ctrl+F) to find a setting:

- **General**: language, theme (System, Dark or Light), start with Windows.
- **Widget**: mode (Normal, Compact or Taskbar; with more than one monitor, pick which taskbar the strip sits on), click-through, lock, opacity, usage alert (bars turn red above 70, 80 or 90%) and an optional Windows notification when usage passes it.
- **Buddies**: show them, maximum buddies (1 to 6, one per Claude Code session; more than 3 uses more resources), force animations, react to music (Spotify) and meetings (Teams), and their little life: video game before beer time, Friday party hat, sweat near the usage limit, party when the 5-hour session resets, nap after 10 idle minutes, stretch after an hour of work, react to clicks (needs click-through off): click a buddy for a little jump, or hold and release it to throw it across the screen. It comes back angry, on foot, over your windows and the taskbar.
- **Festive outfits** (on by default): the buddies dress up for six holidays, wearing the outfit during the holiday instead of the Friday hat: Christmas (December 1 to 25), New Year (December 26 to January 1), Carnival (Friday to Tuesday), Easter (from the Monday before Easter to Easter Sunday), Festa Junina (Brazilian June festival, June 1 to 30) and Halloween (October 24 to 31). Carnival and Easter move every year, so their dates follow the calendar. You can turn each holiday off, change its dates (up to 60 days) and open the **fitting room** to see every outfit in all the animations, any time of the year.
- **Workday** (off by default): your hours, days and lunch. A green bar shows how long until you go home, with fireworks and cheering at lunch and at the end of the day (not in taskbar mode, during Teams meetings or with reduced motion). Optional overtime counter in orange; it restarts from the first activity if you reopen the app.
- **Claude Code**: which account to follow, add an account folder, turn the integration on or off.
- **Security**: the personal data filter (on by default, with every kind of data ticked except names; untick what you don't need). Before a prompt goes to Claude, a hook checks it for personal data (CPF, CNPJ, RG, credit card, email, phone, date and place of birth, home address, public IP address, location, session cookies, income and, if you tick it, first and last names), secrets (API keys, tokens, private keys), sensitive data under the LGPD (health, religion, racial or ethnic origin, political opinion, union membership, genetic data, biometrics, sex life) and data about children and teenagers. Sensitive data is found by words and context: **With context** (recommended) only counts a term that is about a person, **Strict** counts the term on its own. If it finds something, the prompt is not sent, the buddy shreds the paper, and Claude Code shows why and two ways out: **send it without the data** (a version with the data replaced by markers like `[CPF-1]`, already on your clipboard and kept out of Windows clipboard history: paste it and send) or **"I checked it"** (send it again starting with the code shown, such as `#reviewed-K5MY`; the code only works for that exact data, and never for keys and tokens). Both can be turned off. It works even with the widget closed. **Sensitive files** (on by default) also keeps Claude from reading `.env` files, private keys and credential files through its Read and Grep tools; each read waits for the filter, which can add a small delay on a slow computer. You can turn the filter off in your own `settings.json`: it is a safety net, not a company data-loss control. You can also test a piece of text to see whether it would be blocked (and what the version without the data would look like), and see how many prompts were blocked in the last 7 days. It finds data by its format and by words, so it will sometimes miss something or block something harmless: check the masked version before you send it.
- **Versions**: check now, install the new version, check automatically, and what's new in this version.

Click-through, taskbar mode, music and meetings start on. Your changes are saved.

## Updates

The installed app checks GitHub for a new version every 6 hours, downloads it in the background and installs it when you click **Restart and install** (tray or Settings) or quit the app. Turn it off with **Check for new versions** in Settings. The portable app only tells you a new version exists.

## Privacy

- Your Claude login token is read from Claude Code's own files and sent only to `api.anthropic.com`.
- The hook sends the widget only the event name, session id, tool name and account folder. Never file contents or commands.
- From Spotify it reads only playing or paused; from Teams only whether the mic or camera is on. Nothing leaves your computer.
- While a buddy is thrown across the screen, the widget reads only the position and size of your open windows, so it can walk on them. Never their title or content, and only while the buddy is away from its place.
- The personal data filter reads your prompt only on your computer. It never saves or sends it, and tells the widget only that a prompt was blocked. For the counter in Settings, it keeps the time and the kind of data of each block and of each "I checked it" (never the text), for 30 days. The only copy it makes is the masked version, on your clipboard.

## Uninstall

Turn off **Claude Code integration** and **Personal data filter** in Settings, then uninstall from Windows Settings → Apps.

---

## Português

Widget para Windows que mostra o uso do seu plano do Claude (sessão de 5 h e semana) e tem bonequinhos em pixel art, um por sessão do Claude Code, que reagem ao que o Claude Code está fazendo.

### Instalar

1. Baixe o **[Claude-Buddy-setup.exe](https://github.com/Jplmedinilha/claude-buddy/releases/latest/download/Claude-Buddy-setup.exe)** e abra. Ele instala só para o seu usuário e não pede administrador.
   Sem instalar? Use o [Claude-Buddy-portable.exe](https://github.com/Jplmedinilha/claude-buddy/releases/latest/download/Claude-Buddy-portable.exe).
2. Se o Windows SmartScreen avisar (o app não é assinado): **Mais informações → Executar assim mesmo**.
3. Clique no aviso amarelo **⚠** do widget e escolha **Ativar**, para os bonecos acompanharem o Claude Code.

Precisa de Windows 10 ou 11, do Claude Code com login feito e do [Node.js](https://nodejs.org) (o hook roda com `node`).

### Usar

Clique com o botão direito no ícone do Claude Buddy na bandeja para os atalhos rápidos (travar, click-through, compacto, barra de tarefas, esconder boneco) e o **Idioma**. O resto fica em **Configurações…** (ou clique duplo no ícone). Escolha uma seção no menu da esquerda ou, para achar uma configuração, digite na busca do alto (ou aperte Ctrl+F):

- **Geral**: idioma, tema (Sistema, Escuro ou Claro), iniciar com o Windows.
- **Widget**: modo (Normal, Compacto ou Barra de tarefas; com mais de um monitor, escolha em qual barra de tarefas a faixa fica), click-through, travar, opacidade, alerta de uso (barras vermelhas acima de 70, 80 ou 90%) e uma notificação do Windows opcional quando o uso passa dele.
- **Bonecos**: mostrar, máximo de bonecos (1 a 6, um por sessão do Claude Code; mais de 3 usa mais recursos), forçar animações, reagir à música (Spotify) e a reuniões (Teams), e a vidinha deles: videogame antes da hora da cerveja, chapéu de festa na sexta, suor perto do limite de uso, festa quando a sessão de 5 h reseta, cochilo depois de 10 min parado, alongamento depois de 1 h de trabalho, reação ao clique (precisa do click-through desligado): clique num boneco para um pulinho, ou segure e solte para jogá-lo pela tela. Ele volta bravo, a pé, pelas janelas e pela barra de tarefas.
- **Roupas festivas** (vem ligado): os bonecos se vestem para seis festas, com a roupa no lugar do chapéu de sexta durante a festa: Natal (1º a 25 de dezembro), Ano Novo (26 de dezembro a 1º de janeiro), Carnaval (da sexta à terça), Páscoa (da segunda antes da Páscoa ao domingo de Páscoa), Festa Junina (1º a 30 de junho) e Halloween (24 a 31 de outubro). O Carnaval e a Páscoa mudam todo ano, então as datas deles seguem o calendário. Dá para desligar cada festa, mudar as datas (até 60 dias) e abrir o **provador** para ver cada roupa em todas as animações, em qualquer época do ano.
- **Expediente** (vem desligado): seu horário, dias e almoço. Uma barra verde mostra quanto falta para ir embora, com fogos e comemoração no almoço e na saída (não no modo barra de tarefas, em reunião no Teams nem com movimento reduzido). Contador de hora extra opcional, em laranja; ele recomeça da primeira atividade se você reabrir o app.
- **Claude Code**: qual conta acompanhar, adicionar pasta de conta, ligar ou desligar a integração.
- **Segurança**: o filtro de dados pessoais (vem ligado, com todos os tipos de dado marcados menos o nome; desmarque o que não precisar). Antes de o prompt ir para o Claude, um hook confere se ele tem dados pessoais (CPF, CNPJ, RG, cartão, e-mail, telefone, data e local de nascimento, endereço, IP público, localização, cookies de sessão, renda e, se você marcar, nome e sobrenome), segredos (chave de API, token, chave privada), dados sensíveis da LGPD (saúde, religião, origem racial ou étnica, opinião política, filiação sindical, dado genético, biometria, vida sexual) e dados de crianças e adolescentes. Os sensíveis são achados por palavras e contexto: **Com contexto** (recomendado) só conta o termo que fala de uma pessoa, **Estrito** conta o termo sozinho. Se achar, o prompt não é enviado, o boneco tritura o papel e o Claude Code mostra o motivo e duas saídas: **enviar sem os dados** (uma versão com os dados trocados por marcadores como `[CPF-1]`, já na área de transferência e fora do histórico do Windows: cole e envie) ou **"Eu revisei"** (envie de novo começando com o código mostrado, como `#revisado-K5MY`; o código só vale para aqueles dados e nunca para chaves e tokens). As duas podem ser desligadas. Funciona mesmo com o widget fechado. **Arquivos sensíveis** (vem ligado) também não deixa o Claude ler arquivos `.env`, chaves privadas e arquivos de credenciais pelas ferramentas Read e Grep; cada leitura espera o filtro, o que pode atrasar um pouco em computador lento. Dá para desligar o filtro no seu próprio `settings.json`: é uma rede de proteção, não um controle corporativo contra vazamento. Dá também para testar um texto e ver se ele seria barrado (e como ficaria a versão sem os dados), e ver quantos prompts foram barrados nos últimos 7 dias. Ele acha os dados pelo formato e por palavras, então às vezes deixa passar algo ou barra algo inofensivo: confira a versão mascarada antes de enviar.
- **Versões**: procurar agora, instalar a versão nova, procurar sozinho e as novidades desta versão.

Click-through, barra de tarefas, música e reuniões já vêm ligados. O que você mudar fica salvo.

### Atualizações

O app instalado procura versão nova no GitHub a cada 6 horas, baixa em segundo plano e instala quando você clica em **Reiniciar e instalar** (bandeja ou Configurações) ou fecha o app. Para desligar, desmarque **Procurar novas versões** nas Configurações. O portátil só avisa que há versão nova.

### Privacidade

- O token de login do Claude é lido dos arquivos do próprio Claude Code e só vai para `api.anthropic.com`.
- O hook manda ao widget só o nome do evento, o id da sessão, o nome da ferramenta e a pasta da conta. Nunca o conteúdo de arquivos ou comandos.
- Do Spotify, lê só se está tocando ou pausado; do Teams, só se o microfone ou a câmera estão ligados. Nada sai do seu computador.
- Enquanto um boneco é jogado pela tela, o widget lê só a posição e o tamanho das janelas abertas, para ele andar nelas. Nunca o título ou o conteúdo, e só enquanto o boneco está fora do lugar.
- O filtro de dados pessoais lê o prompt só no seu computador. Nunca o grava nem o envia, e só avisa o widget de que um prompt foi barrado. Para o contador das Configurações, guarda a hora e o tipo de dado de cada bloqueio e de cada "Eu revisei" (nunca o texto), por 30 dias. A única cópia que ele faz é a versão mascarada, na área de transferência.

### Desinstalar

Desligue **Integração com o Claude Code** e **Filtro de dados pessoais** nas Configurações do Claude Buddy e desinstale em Configurações do Windows → Aplicativos.

---

## Development

```bash
npm install
npm run dev        # widget with hot reload
npm run dev:mock   # fake usage and sessions
npm test
npm run typecheck
```

Release: bump `version` in `package.json`, commit, `git tag vX.Y.Z && git push --tags`. The `Release` workflow builds a draft release; publish it to ship. See [CLAUDE.md](CLAUDE.md) for the architecture.
