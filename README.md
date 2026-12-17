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

Right-click the Claude Buddy icon in the tray for every option:

- **Language**: Português or English.
- **Click-through mode**: clicks go through the widget. Turn it off to drag it.
- **Taskbar mode**: the widget sits on top of the Windows taskbar.
- **Compact mode**, **Hide buddy**, **Opacity**, **Start with Windows**.
- **React to music** (Spotify) and **React to meetings** (Teams).
- **Claude Code account**: pick which account to follow, if you have more than one.
- **Claude Code integration**: turn the hook on or off for every account.

Click-through, taskbar mode, music and meetings start on. Your changes are saved.

## Updates

The installed app checks GitHub for a new version every 6 hours, downloads it in the background and installs it when you click **Restart and install** in the tray or quit the app. Turn it off with **Check for new versions**. The portable app only tells you a new version exists.

## Privacy

- Your Claude login token is read from Claude Code's own files and sent only to `api.anthropic.com`.
- The hook sends the widget only the event name, session id, tool name and account folder. Never file contents or commands.
- From Spotify it reads only playing or paused; from Teams only whether the mic or camera is on. Nothing leaves your computer.

## Uninstall

Turn off **Claude Code integration** in the tray, then uninstall from Windows Settings → Apps.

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

Clique com o botão direito no ícone do Claude Buddy na bandeja para ver todas as opções:

- **Idioma**: Português ou English.
- **Modo click-through**: os cliques atravessam o widget. Desligue para arrastar.
- **Modo barra de tarefas**: o widget fica em cima da barra de tarefas do Windows.
- **Modo compacto**, **Esconder boneco**, **Opacidade**, **Iniciar com o Windows**.
- **Reagir à música** (Spotify) e **Reagir a reuniões** (Teams).
- **Conta do Claude Code**: qual conta acompanhar, se você tiver mais de uma.
- **Integração com o Claude Code**: liga ou desliga o hook em todas as contas.

Click-through, barra de tarefas, música e reuniões já vêm ligados. O que você mudar fica salvo.

### Atualizações

O app instalado procura versão nova no GitHub a cada 6 horas, baixa em segundo plano e instala quando você clica em **Reiniciar e instalar** na bandeja ou fecha o app. Para desligar, desmarque **Procurar novas versões**. O portátil só avisa que há versão nova.

### Privacidade

- O token de login do Claude é lido dos arquivos do próprio Claude Code e só vai para `api.anthropic.com`.
- O hook manda ao widget só o nome do evento, o id da sessão, o nome da ferramenta e a pasta da conta. Nunca o conteúdo de arquivos ou comandos.
- Do Spotify, lê só se está tocando ou pausado; do Teams, só se o microfone ou a câmera estão ligados. Nada sai do seu computador.

### Desinstalar

Desmarque **Integração com o Claude Code** na bandeja e desinstale em Configurações do Windows → Aplicativos.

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
