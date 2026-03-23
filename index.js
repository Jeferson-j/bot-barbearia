const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");

// 🧠 CONFIG DE HORÁRIOS
const horarios = {
  0: null, // domingo
  1: null, // segunda
  2: { inicio: "08:30", fim: "19:00", pausa: ["12:00", "13:00"] },
  3: { inicio: "08:30", fim: "19:00", pausa: ["12:00", "13:00"] },
  4: { inicio: "08:30", fim: "19:00", pausa: ["12:00", "13:00"] },
  5: { inicio: "08:30", fim: "19:00", pausa: ["12:00", "13:00"] },
  6: { inicio: "09:00", fim: "14:30", pausa: null },
};

// ⏰ FUNÇÃO DE VALIDAÇÃO
function estaDentroDoHorario() {
  const agora = new Date();
  const dia = agora.getDay();

  const config = horarios[dia];
  if (!config) return false;

  const agoraMin = agora.getHours() * 60 + agora.getMinutes();
  const [hInicio, mInicio] = config.inicio.split(":").map(Number);
  const [hFim, mFim] = config.fim.split(":").map(Number);

  const inicioMin = hInicio * 60 + mInicio;
  const fimMin = hFim * 60 + mFim;

  if (agoraMin < inicioMin || agoraMin >= fimMin) return false;

  if (config.pausa) {
    const [hPausaIni, mPausaIni] = config.pausa[0].split(":").map(Number);
    const [hPausaFim, mPausaFim] = config.pausa[1].split(":").map(Number);

    const pausaIniMin = hPausaIni * 60 + mPausaIni;
    const pausaFimMin = hPausaFim * 60 + mPausaFim;

    if (agoraMin >= pausaIniMin && agoraMin < pausaFimMin) {
      return false;
    }
  }

  return true;
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("sessao_codigo");
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    auth: state,
    version,
  });

  const clientes = {};
  const atendendo = {};
  const timers = {};
  const avisadoForaHorario = {};
  const aguardandoConfirmacao = {};

  const menuTexto = `👋 Olá! Bem-vindo à barbearia 💈

Escolha uma opção:

1️⃣ Localização 📍
2️⃣ Planos Mensais 💳
3️⃣ Cortes ✂️
4️⃣ Barba 🧔
5️⃣ Horários ⏰
6️⃣ Falar com atendente 👨‍💼`;

  // 🔑 Pareamento
  if (!sock.authState.creds.registered) {
    const numero = "5521984937539";

    setTimeout(async () => {
      const code = await sock.requestPairingCode(numero);
      console.log("🔑 Código:", code);
    }, 3000);
  }

  // 🔌 Conexão
  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === "open") console.log("✅ Conectado!");
    if (connection === "close") {
      const reason = lastDisconnect?.error?.output?.statusCode;
      if (reason !== DisconnectReason.loggedOut) startBot();
    }
  });

  sock.ev.on("creds.update", saveCreds);

  // ⏰ DISPARO AUTOMÁTICO ÀS 08H
  let jaEnviouHoje = false;
  setInterval(async () => {
    const agora = new Date();
    if (agora.getHours() === 8 && agora.getMinutes() === 0 && !jaEnviouHoje) {
      for (let numero of Object.keys(clientes)) {
        await sock.sendMessage(numero, {
          text: "🌞 Bom dia! Já estamos em funcionamento!",
        });
      }
      jaEnviouHoje = true;
    }
    if (agora.getHours() === 0 && agora.getMinutes() === 0)
      jaEnviouHoje = false;
  }, 60000);

  // 💬 MENSAGENS
  sock.ev.on("messages.upsert", async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const jid = msg.key.remoteJid;
    const texto = (
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      ""
    )
      .toLowerCase()
      .trim();

    console.log("📩", texto);

    // ⏰ HORÁRIO
    if (!estaDentroDoHorario()) {
      if (!avisadoForaHorario[jid]) {
        avisadoForaHorario[jid] = true;
        await sock.sendMessage(jid, {
          text: `⏰ Fora do horário.

🕗 Ter a Sex: 08:30 às 19:00
⏸️ Pausa: 12:00 às 13:00
Sábado: 09:00 às 14:30
Dom e Seg: Fechado`,
        });
      }
      return;
    }
    avisadoForaHorario[jid] = false;

    // 👨‍💼 ATENDIMENTO HUMANO
    if (atendendo[jid]) {
      if (aguardandoConfirmacao[jid]) {
        if (texto === "1") {
          atendendo[jid] = false;
          aguardandoConfirmacao[jid] = false;
          await sock.sendMessage(jid, {
            text: "✅ Atendimento encerrado.\n\n" + menuTexto,
          });
          return;
        }
        if (texto === "2") {
          aguardandoConfirmacao[jid] = false;
          await sock.sendMessage(jid, {
            text: "👨‍💼 Continuando atendimento...",
          });
          timers[jid] = setTimeout(
            () => {
              aguardandoConfirmacao[jid] = true;
              sock.sendMessage(jid, {
                text: "⏳ Deseja encerrar?\n\n1️⃣ Sim\n2️⃣ Não",
              });
            },
            5 * 60 * 1000,
          );
          return;
        }
        await sock.sendMessage(jid, {
          text: "❌ Opção inválida.\n\n1️⃣ Sim\n2️⃣ Não",
        });
        return;
      }
      if (timers[jid]) clearTimeout(timers[jid]);
      timers[jid] = setTimeout(
        () => {
          aguardandoConfirmacao[jid] = true;
          sock.sendMessage(jid, {
            text: "⏳ Deseja encerrar?\n\n1️⃣ Sim\n2️⃣ Não",
          });
        },
        5 * 60 * 1000,
      );
      return;
    }

    // 🧠 PRIMEIRO CONTATO
    if (!clientes[jid]) {
      clientes[jid] = true;
      await sock.sendMessage(jid, { text: menuTexto });
      return;
    }

    // 📋 MENU
    if (texto.includes("menu") || texto.includes("oi")) {
      await sock.sendMessage(jid, { text: menuTexto });
      return;
    }

    // 👨‍💼 ENTRAR NO ATENDENTE
    if (texto === "6" || texto.includes("atendente")) {
      atendendo[jid] = true;
      aguardandoConfirmacao[jid] = false;
      timers[jid] = setTimeout(
        () => {
          aguardandoConfirmacao[jid] = true;
          sock.sendMessage(jid, {
            text: "⏳ Deseja encerrar?\n\n1️⃣ Sim\n2️⃣ Não",
          });
        },
        5 * 60 * 1000,
      );
      await sock.sendMessage(jid, { text: "👨‍💼 Atendimento iniciado." });
      return;
    }

    // 📍 LOCALIZAÇÃO
    if (texto === "1") {
      await sock.sendMessage(jid, {
        text: "📍 Rua Exemplo, 123\n\nDigite *menu* para voltar.",
      });
      return;
    }
    // 💳 PLANOS
    if (texto === "2") {
      await sock.sendMessage(jid, {
        text: "💳 Planos disponíveis...\n\nDigite *menu* para voltar.",
      });
      return;
    }
    // ✂️ CORTES
    if (texto === "3") {
      await sock.sendMessage(jid, {
        text: "✂️ Cortes disponíveis...\n\nDigite *menu* para voltar.",
      });
      return;
    }
    // 🧔 BARBA
    if (texto === "4") {
      await sock.sendMessage(jid, {
        text: "🧔 Serviços de barba...\n\nDigite *menu* para voltar.",
      });
      return;
    }
    // ⏰ HORÁRIOS
    if (texto === "5") {
      await sock.sendMessage(jid, {
        text: `🕗 Funcionamento:
Ter a Sex: 08:30 às 19:00
⏸️ Pausa: 12:00 às 13:00
Sábado: 09:00 às 14:30
Dom e Seg: Fechado

Digite *menu* para voltar.`,
      });
      return;
    }

    // 🚨 OPÇÃO INVÁLIDA
    if (/^\d+$/.test(texto)) {
      await sock.sendMessage(jid, {
        text: `❌ Opção inválida!\n\n${menuTexto}`,
      });
      return;
    }

    // 🤖 FALLBACK
    await sock.sendMessage(jid, { text: "🤖 Digite *menu* para ver opções." });
  });
}

startBot();
