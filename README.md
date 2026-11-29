# Kronos Stutter — Downloads & Atualizações Oficiais (Beta)

Repositório público oficial de distribuição e feed de atualizações automáticas (`ATT`) do **Kronos Stutter** — sintetizador/renderizador rítmico para produções eletrônicas (Piano Roll Synth, Stutter Ramp, Tape Stop, Formant Lock, Slice Chop & Fit Drop).

> O código-fonte permanece privado em outro repositório. Este espaço hospeda exclusivamente os instaladores verificados e o manifest `version.json`.

---

## Download Rápido

Acesse a seção **[Releases](https://github.com/RiamGabriel123/kronos-stutter-releases/releases/latest)** e baixe o instalador do seu sistema:

- **Windows (64-bit):** `KronosStutter-Setup-X.Y.Z-Win64.exe`
  - Instala **VST3 (`x64`)** + **Standalone (`.exe`)** — zero dependências extras.
- **macOS Universal (Apple Silicon + Intel):** `KronosStutter-X.Y.Z-macOS-Universal.pkg` *(disponível após build macOS no CI)*
  - Instala **VST3** + **Audio Unit (`AU`)** + **Standalone (`.app`)**.

---

## DAWs Compatíveis & Onde Encontrar os Arquivos Instalados

| DAW | Formato | Caminho Padrão no Sistema |
| :--- | :--- | :--- |
| **FL Studio** | VST3 | Windows: `C:\Program Files\Common Files\VST3\` · macOS: `/Library/Audio/Plug-Ins/VST3/` |
| **Ableton Live** | VST3 / AU | VST3 ou `/Library/Audio/Plug-Ins/Components/` |
| **Logic Pro** | AU (`.component`) | macOS: `/Library/Audio/Plug-Ins/Components/` |
| **Steinberg Cubase** | VST3 | Categoria `Instrument / Synth` |
| **Studio One** | VST3 / AU | Caminhos padrão do sistema |
| **REAPER** | VST3 / AU | Caminhos padrão do sistema |
| **Avid Pro Tools** | AAX (planejado) | Em breve |

---

## Atualizações Automáticas (`ATT`)
O **Kronos Stutter** verifica periodicamente este repositório ao abrir na sua DAW. Quando uma versão mais nova estiver disponível, o botão **`ATT vX.Y.Z`** aparecerá em verde no cabeçalho do plugin com acesso direto ao download do novo instalador.

---

## Aviso do Sistema na Fase Beta (Sem Assinatura Comercial Paga)
- **Windows SmartScreen:** clique em **Mais informações** → **Executar assim mesmo**.
- **macOS Gatekeeper:** se bloqueado na primeira abertura, acesse **Ajustes do Sistema → Privacidade e Segurança → Abrir Mesmo Assim**.
