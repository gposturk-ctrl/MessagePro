import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'db.json');

function blank() {
  return { users: [], sessions: [], chats: [], messages: [], contacts: [], statuses: [], settings: {} };
}

export const store = (() => {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    data = blank();
  }
  const base = blank();
  for (const key of Object.keys(base)) {
    if (data[key] === undefined || data[key] === null) data[key] = base[key];
  }
  return data;
})();

let writeTimer = null;

export function flush() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  try {
    const tmp = `${DB_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store));
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[store] kon niet opslaan:', err.message);
  }
}

export function save() {
  if (!writeTimer) writeTimer = setTimeout(flush, 120);
}

process.on('exit', flush);
process.on('SIGTERM', () => {
  flush();
  process.exit(0);
});

export const uid = (prefix = '') => prefix + crypto.randomBytes(8).toString('hex');

/* ------------------------------------------------------------------ */
/* gebruikers                                                          */
/* ------------------------------------------------------------------ */

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(password), salt, 64).toString('hex') };
}

export function verifyPassword(password, user) {
  if (!user || !user.hash || !user.salt) return false;
  const { hash } = hashPassword(password, user.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const publicUser = (user) =>
  user
    ? {
        id: user.id,
        username: user.username,
        name: user.name,
        phone: user.phone || '',
        about: user.about || '',
        avatar: user.avatar || null,
        lastSeen: user.lastSeen || null,
      }
    : null;

export const userById = (id) => store.users.find((u) => u.id === id) || null;
export const userByUsername = (username) =>
  store.users.find((u) => u.username.toLowerCase() === String(username || '').toLowerCase()) || null;
export const publicUsers = (ids) => ids.map((id) => publicUser(userById(id))).filter(Boolean);

export function createUser({ username, name, password, phone = '', about = '' }) {
  const clean = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._]{3,24}$/.test(clean)) {
    throw httpError(400, 'Gebruikersnaam moet 3-24 tekens zijn (a-z, 0-9, punt of _).');
  }
  if (String(password || '').length < 6) throw httpError(400, 'Wachtwoord moet minstens 6 tekens zijn.');
  if (userByUsername(clean)) throw httpError(409, 'Deze gebruikersnaam is al bezet.');

  const { salt, hash } = hashPassword(password);
  const user = {
    id: uid('u_'),
    username: clean,
    name: String(name || clean).trim().slice(0, 40),
    phone: String(phone || '').trim().slice(0, 24),
    about: String(about || 'Beschikbaar').slice(0, 120),
    avatar: null,
    salt,
    hash,
    createdAt: Date.now(),
    lastSeen: Date.now(),
    blocked: [],
  };
  store.users.push(user);
  save();
  return user;
}

export function touchLastSeen(userId) {
  const user = userById(userId);
  if (!user) return;
  user.lastSeen = Date.now();
  save();
}

/* ------------------------------------------------------------------ */
/* sessies                                                             */
/* ------------------------------------------------------------------ */

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  store.sessions.push({ token, userId, createdAt: Date.now() });
  save();
  return token;
}

export function sessionUser(token) {
  if (!token) return null;
  const session = store.sessions.find((s) => s.token === token);
  if (!session) return null;
  return userById(session.userId);
}

export function destroySession(token) {
  const index = store.sessions.findIndex((s) => s.token === token);
  if (index >= 0) {
    store.sessions.splice(index, 1);
    save();
  }
}

/* ------------------------------------------------------------------ */
/* instellingen                                                        */
/* ------------------------------------------------------------------ */

export function settingsFor(userId) {
  if (!store.settings[userId]) {
    store.settings[userId] = {
      theme: 'dark',
      wallpaper: 'aurora',
      sendOnEnter: true,
      readReceipts: true,
      showLastSeen: true,
      notifications: true,
      sound: true,
      chats: {},
    };
  }
  return store.settings[userId];
}

export function chatPrefs(userId, chatId) {
  const settings = settingsFor(userId);
  if (!settings.chats[chatId]) settings.chats[chatId] = {};
  return settings.chats[chatId];
}

/* ------------------------------------------------------------------ */
/* chats                                                               */
/* ------------------------------------------------------------------ */

export const chatById = (id) => store.chats.find((c) => c.id === id) || null;
export const isMember = (chat, userId) => Boolean(chat && chat.members.includes(userId));

export function getOrCreateDm(userA, userB) {
  if (userA === userB) throw httpError(400, 'Je kunt geen gesprek met jezelf starten.');
  const existing = store.chats.find(
    (c) => c.type === 'dm' && c.members.length === 2 && c.members.includes(userA) && c.members.includes(userB),
  );
  if (existing) return existing;
  const chat = {
    id: uid('c_'),
    type: 'dm',
    name: null,
    avatar: null,
    about: '',
    members: [userA, userB],
    admins: [],
    createdBy: userA,
    createdAt: Date.now(),
    reads: {},
    disappearingHours: 0,
  };
  store.chats.push(chat);
  save();
  return chat;
}

export function createGroup({ name, memberIds, createdBy }) {
  const members = Array.from(new Set([createdBy, ...memberIds])).filter((id) => userById(id));
  if (members.length < 2) throw httpError(400, 'Een groep heeft minstens twee deelnemers nodig.');
  const chat = {
    id: uid('c_'),
    type: 'group',
    name: String(name || 'Nieuwe groep').trim().slice(0, 60),
    avatar: null,
    about: '',
    members,
    admins: [createdBy],
    createdBy,
    createdAt: Date.now(),
    reads: {},
    disappearingHours: 0,
  };
  store.chats.push(chat);
  save();
  return chat;
}

export function chatsForUser(userId) {
  return store.chats.filter((c) => c.members.includes(userId));
}

/* ------------------------------------------------------------------ */
/* berichten                                                           */
/* ------------------------------------------------------------------ */

export const messageById = (id) => store.messages.find((m) => m.id === id) || null;

export function chatMessages(chatId) {
  return store.messages.filter((m) => m.chatId === chatId);
}

export function disappearingCutoff(chat) {
  if (!chat || !chat.disappearingHours) return 0;
  return Date.now() - chat.disappearingHours * 3600 * 1000;
}

export function visibleTo(message, viewerId) {
  if (!message) return false;
  if (message.deletedFor && message.deletedFor.includes(viewerId)) return false;
  return true;
}

export function publicMessage(message, viewerId) {
  const readBy = (message.readBy || []).filter((id) => id !== viewerId);
  return {
    id: message.id,
    chatId: message.chatId,
    senderId: message.senderId,
    type: message.type,
    text: message.deleted ? '' : message.text,
    media: message.deleted ? null : message.media || null,
    replyTo: message.replyTo || null,
    createdAt: message.createdAt,
    editedAt: message.editedAt || null,
    deleted: Boolean(message.deleted),
    starred: Boolean(message.starredBy && message.starredBy.includes(viewerId)),
    reactions: message.reactions || {},
    readBy,
    deliveredTo: (message.deliveredTo || []).filter((id) => id !== viewerId),
  };
}

export function listMessages(chatId, viewerId, { before = 0, limit = 60 } = {}) {
  const chat = chatById(chatId);
  const cutoff = disappearingCutoff(chat);
  const all = store.messages
    .filter((m) => m.chatId === chatId && visibleTo(m, viewerId))
    .filter((m) => (cutoff ? m.createdAt > cutoff : true))
    .sort((a, b) => a.createdAt - b.createdAt);
  const filtered = before ? all.filter((m) => m.createdAt < before) : all;
  const slice = filtered.slice(-limit);
  return { messages: slice.map((m) => publicMessage(m, viewerId)), hasMore: filtered.length > slice.length };
}

export function addMessage(chat, senderId, payload) {
  const message = {
    id: uid('m_'),
    chatId: chat.id,
    senderId,
    type: payload.type || 'text',
    text: String(payload.text || '').slice(0, 6000),
    media: payload.media || null,
    replyTo: payload.replyTo || null,
    createdAt: Date.now(),
    editedAt: null,
    deleted: false,
    deletedFor: [],
    starredBy: [],
    reactions: {},
    readBy: [],
    deliveredTo: [],
  };
  store.messages.push(message);
  save();
  return message;
}

export function lastMessageFor(chatId, viewerId) {
  const chat = chatById(chatId);
  const cutoff = disappearingCutoff(chat);
  const list = store.messages.filter(
    (m) => m.chatId === chatId && visibleTo(m, viewerId) && (cutoff ? m.createdAt > cutoff : true),
  );
  return list.length ? publicMessage(list[list.length - 1], viewerId) : null;
}

export function unreadCount(chat, viewerId) {
  const lastRead = (chat.reads && chat.reads[viewerId]) || 0;
  const cutoff = disappearingCutoff(chat);
  return store.messages.filter(
    (m) =>
      m.chatId === chat.id &&
      m.senderId !== viewerId &&
      m.createdAt > lastRead &&
      visibleTo(m, viewerId) &&
      (cutoff ? m.createdAt > cutoff : true),
  ).length;
}

export function chatSummary(chat, viewerId) {
  const prefs = chatPrefs(viewerId, chat.id);
  const other = chat.type === 'dm' ? publicUser(userById(chat.members.find((id) => id !== viewerId))) : null;
  return {
    id: chat.id,
    type: chat.type,
    name: chat.type === 'group' ? chat.name : other?.name || 'Onbekend',
    avatar: chat.type === 'group' ? chat.avatar : other?.avatar || null,
    about: chat.type === 'group' ? chat.about : other?.about || '',
    members: publicUsers(chat.members),
    memberIds: chat.members,
    admins: chat.admins || [],
    createdBy: chat.createdBy,
    createdAt: chat.createdAt,
    other,
    reads: chat.reads || {},
    disappearingHours: chat.disappearingHours || 0,
    lastMessage: lastMessageFor(chat.id, viewerId),
    unread: unreadCount(chat, viewerId),
    muted: Boolean(prefs.muted),
    pinned: Boolean(prefs.pinned),
    archived: Boolean(prefs.archived),
    wallpaper: prefs.wallpaper || null,
  };
}

/* ------------------------------------------------------------------ */
/* contacten                                                           */
/* ------------------------------------------------------------------ */

export function addContact(ownerId, userId) {
  if (ownerId === userId) throw httpError(400, 'Je kunt jezelf niet als contact toevoegen.');
  const exists = store.contacts.find((c) => c.ownerId === ownerId && c.userId === userId);
  if (exists) return exists;
  const contact = { id: uid('ct_'), ownerId, userId, nickname: null, createdAt: Date.now() };
  store.contacts.push(contact);
  save();
  return contact;
}

export function contactsFor(ownerId) {
  return store.contacts
    .filter((c) => c.ownerId === ownerId)
    .map((c) => ({ ...publicUser(userById(c.userId)), contactId: c.id, nickname: c.nickname }))
    .filter((c) => c.id);
}

export function removeContact(ownerId, userId) {
  const index = store.contacts.findIndex((c) => c.ownerId === ownerId && c.userId === userId);
  if (index >= 0) {
    store.contacts.splice(index, 1);
    save();
    return true;
  }
  return false;
}

export function contactIds(ownerId) {
  return store.contacts.filter((c) => c.ownerId === ownerId).map((c) => c.userId);
}

/* ------------------------------------------------------------------ */
/* statusupdates                                                       */
/* ------------------------------------------------------------------ */

const STATUS_TTL = 24 * 3600 * 1000;

export function activeStatuses() {
  const now = Date.now();
  const fresh = store.statuses.filter((s) => now - s.createdAt < STATUS_TTL);
  if (fresh.length !== store.statuses.length) {
    store.statuses = fresh;
    save();
  }
  return fresh;
}

export function addStatus(userId, { type = 'text', text = '', media = null, bg = null }) {
  const status = {
    id: uid('s_'),
    userId,
    type,
    text: String(text || '').slice(0, 400),
    media,
    bg: bg || 'aurora',
    createdAt: Date.now(),
    viewers: [],
  };
  store.statuses.push(status);
  save();
  return status;
}

export function statusFeed(viewerId) {
  const allowed = new Set([viewerId, ...contactIds(viewerId)]);
  const statuses = activeStatuses()
    .filter((s) => allowed.has(s.userId))
    .sort((a, b) => a.createdAt - b.createdAt);

  const grouped = new Map();
  for (const status of statuses) {
    if (!grouped.has(status.userId)) grouped.set(status.userId, []);
    grouped.get(status.userId).push({
      id: status.id,
      type: status.type,
      text: status.text,
      media: status.media,
      bg: status.bg,
      createdAt: status.createdAt,
      viewed: status.viewers.includes(viewerId),
      viewers: status.viewers.length,
    });
  }

  return [...grouped.entries()].map(([userId, items]) => ({
    user: publicUser(userById(userId)),
    items,
    latest: items[items.length - 1].createdAt,
    allViewed: items.every((i) => i.viewed),
    mine: userId === viewerId,
  }));
}

/* ------------------------------------------------------------------ */
/* zoeken                                                              */
/* ------------------------------------------------------------------ */

export function searchMessages(userId, query) {
  const term = String(query || '').trim().toLowerCase();
  if (term.length < 2) return [];
  const chatIds = new Set(chatsForUser(userId).map((c) => c.id));
  return store.messages
    .filter(
      (m) =>
        chatIds.has(m.chatId) &&
        !m.deleted &&
        visibleTo(m, userId) &&
        ((m.text || '').toLowerCase().includes(term) || (m.media?.name || '').toLowerCase().includes(term)),
    )
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 40)
    .map((m) => {
      const chat = chatById(m.chatId);
      return {
        message: publicMessage(m, userId),
        chat: chat ? { id: chat.id, type: chat.type, name: chat.name } : null,
        chatLabel: chat
          ? chat.type === 'group'
            ? chat.name
            : publicUser(userById(chat.members.find((id) => id !== userId)))?.name || 'Gesprek'
          : '',
      };
    });
}

export function starredMessages(userId) {
  const chatIds = new Set(chatsForUser(userId).map((c) => c.id));
  return store.messages
    .filter((m) => chatIds.has(m.chatId) && (m.starredBy || []).includes(userId) && !m.deleted)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((m) => {
      const chat = chatById(m.chatId);
      return {
        message: publicMessage(m, userId),
        chat: chat ? { id: chat.id, type: chat.type, name: chat.name } : null,
        chatLabel: chat
          ? chat.type === 'group'
              ? chat.name
              : publicUser(userById(chat.members.find((id) => id !== userId)))?.name || 'Gesprek'
          : '',
      };
    });
}

/* ------------------------------------------------------------------ */

export function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
