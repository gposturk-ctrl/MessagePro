/**
 * Realtime-integratiecheck.
 * Bewijst dat een bericht dat via de REST API wordt verzonden direct bij de
 * andere gebruiker aankomt via Socket.IO (dus geen pagina-refresh nodig).
 *
 * Gebruik: node scripts/realtime-check.mjs [basis-URL]
 * Exitcode 0 = bezorgd, 1 = mislukt.
 */
import { io } from 'socket.io-client';

const BASE = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const stamp = Date.now().toString(36).slice(-6).toUpperCase();
const TEXT = `realtime-check ${stamp}`;

const fail = (message) => {
  console.error(`FAIL: ${message}`);
  process.exit(1);
};

async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 160)}`);
  return data;
}

const register = (username, name) =>
  call('/api/auth/register', { method: 'POST', body: { username, name, password: 'check1234' } });

function connect(token) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, {
      auth: { token },
      transports: ['polling', 'websocket'],
      reconnection: false,
      timeout: 10000,
    });
    const timer = setTimeout(() => reject(new Error('socket verbond niet binnen 12s')), 12000);
    socket.on('ready', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(new Error(`connect_error: ${err.message}`));
    });
  });
}

try {
  const sender = await register(`chk_a_${stamp}`.toLowerCase(), 'Check A');
  const receiver = await register(`chk_b_${stamp}`.toLowerCase(), 'Check B');
  console.log(`gebruikers aangemaakt: ${sender.user.username} / ${receiver.user.username}`);

  const receiverSocket = await connect(receiver.token);
  console.log(`ontvanger verbonden, transport: ${receiverSocket.io.engine.transport.name}`);

  const delivered = new Promise((resolve) => {
    receiverSocket.on('message:new', ({ chatId, message }) => {
      if (message?.text === TEXT) resolve({ chatId, messageId: message.id });
    });
  });

  if (sender.user.id === receiver.user.id) fail('testgebruikers delen een id');

  const chatData = await call('/api/chats', {
    method: 'POST',
    body: { type: 'dm', userId: receiver.user.id },
    token: sender.token,
  });
  const chatId = chatData?.chat?.id || chatData?.id;
  if (!chatId) fail('geen chatId ontvangen bij aanmaken gesprek');
  console.log(`gesprek aangemaakt: ${chatId}`);

  await call(`/api/chats/${chatId}/messages`, {
    method: 'POST',
    body: { type: 'text', text: TEXT },
    token: sender.token,
  });

  const result = await Promise.race([
    delivered,
    new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
  if (!result) fail('ontvanger kreeg geen message:new binnen 8 seconden');

  console.log(`OK: bericht live bezorgd (chat ${result.chatId}, bericht ${result.messageId})`);
  receiverSocket.close();
  process.exit(0);
} catch (error) {
  fail(error.message);
}
