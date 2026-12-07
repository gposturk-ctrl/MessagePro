import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Server } from 'socket.io';
import multer from 'multer';

import * as db from './store.js';
import { attachRealtime, emitToChat, emitToUser, syncChatRooms, isOnline } from './realtime.js';

const PORT = Number(process.env.PORT || 3000);
const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e7, cors: { origin: true } });

app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

attachRealtime(io);

/* ------------------------------------------------------------------ */
/* uploads                                                             */
/* ------------------------------------------------------------------ */

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, db.UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 12).replace(/[^.a-z0-9]/gi, '') || '';
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 40 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, true),
});

app.use(
  '/uploads',
  express.static(db.UPLOAD_DIR, {
    maxAge: '30d',
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  }),
);

/* ------------------------------------------------------------------ */
/* auth helpers                                                        */
/* ------------------------------------------------------------------ */

function tokenFrom(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return req.query.token || null;
}

function requireAuth(req, _res, next) {
  const user = db.sessionUser(tokenFrom(req));
  if (!user) return next(db.httpError(401, 'Niet ingelogd.'));
  req.user = user;
  next();
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ------------------------------------------------------------------ */
/* auth routes                                                         */
/* ------------------------------------------------------------------ */

app.post(
  '/api/auth/register',
  wrap((req, res) => {
    const { username, name, password, phone, about } = req.body || {};
    const user = db.createUser({ username, name, password, phone, about });
    const token = db.createSession(user.id);
    res.json({ token, user: db.publicUser(user) });
  }),
);

app.post(
  '/api/auth/login',
  wrap((req, res) => {
    const { username, password } = req.body || {};
    const user = db.userByUsername(username);
    if (!user || !db.verifyPassword(password, user)) {
      throw db.httpError(401, 'Gebruikersnaam of wachtwoord is onjuist.');
    }
    db.touchLastSeen(user.id);
    const token = db.createSession(user.id);
    res.json({ token, user: db.publicUser(user) });
  }),
);

app.post('/api/auth/logout', requireAuth, (req, res) => {
  db.destroySession(tokenFrom(req));
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* profiel                                                             */
/* ------------------------------------------------------------------ */

app.get('/api/me', requireAuth, (req, res) => {
  res.json({ user: db.publicUser(req.user), settings: db.settingsFor(req.user.id) });
});

app.patch(
  '/api/me',
  requireAuth,
  wrap((req, res) => {
    const { name, about, phone, avatar } = req.body || {};
    if (typeof name === 'string' && name.trim()) req.user.name = name.trim().slice(0, 40);
    if (typeof about === 'string') req.user.about = about.slice(0, 120);
    if (typeof phone === 'string') req.user.phone = phone.slice(0, 24);
    if (typeof avatar === 'string' || avatar === null) req.user.avatar = avatar;
    db.save();
    res.json({ user: db.publicUser(req.user) });
  }),
);

app.patch(
  '/api/settings',
  requireAuth,
  wrap((req, res) => {
    const settings = db.settingsFor(req.user.id);
    const allowed = ['theme', 'wallpaper', 'sendOnEnter', 'readReceipts', 'showLastSeen', 'notifications', 'sound'];
    for (const key of allowed) {
      if (key in (req.body || {})) settings[key] = req.body[key];
    }
    db.save();
    res.json({ settings });
  }),
);

app.post(
  '/api/upload',
  requireAuth,
  upload.single('file'),
  wrap((req, res) => {
    if (!req.file) throw db.httpError(400, 'Geen bestand ontvangen.');
    const kind = (req.file.mimetype || '').split('/')[0];
    res.json({
      url: `/uploads/${req.file.filename}`,
      name: req.file.originalname || req.file.filename,
      mime: req.file.mimetype,
      size: req.file.size,
      kind: kind === 'image' || kind === 'video' || kind === 'audio' ? kind : 'file',
      duration: Number(req.body?.duration || 0) || null,
    });
  }),
);

/* ------------------------------------------------------------------ */
/* gebruikers & contacten                                              */
/* ------------------------------------------------------------------ */

app.get(
  '/api/users/search',
  requireAuth,
  wrap((req, res) => {
    const term = String(req.query.q || '').trim().toLowerCase();
    if (term.length < 1) return res.json({ users: [] });
    const users = db.store.users
      .filter((u) => u.id !== req.user.id)
      .filter((u) => u.username.includes(term) || u.name.toLowerCase().includes(term) || u.phone.includes(term))
      .slice(0, 20)
      .map((u) => ({ ...db.publicUser(u), online: isOnline(u.id) }));
    res.json({ users });
  }),
);

app.get('/api/contacts', requireAuth, (req, res) => {
  const contacts = db.contactsFor(req.user.id).map((c) => ({ ...c, online: isOnline(c.id) }));
  res.json({ contacts });
});

app.post(
  '/api/contacts',
  requireAuth,
  wrap((req, res) => {
    const { username, userId } = req.body || {};
    const target = userId ? db.userById(userId) : db.userByUsername(username);
    if (!target) throw db.httpError(404, 'Gebruiker niet gevonden.');
    db.addContact(req.user.id, target.id);
    res.json({ contacts: db.contactsFor(req.user.id) });
  }),
);

app.delete(
  '/api/contacts/:userId',
  requireAuth,
  wrap((req, res) => {
    db.removeContact(req.user.id, req.params.userId);
    res.json({ contacts: db.contactsFor(req.user.id) });
  }),
);

app.post(
  '/api/contacts/:userId/block',
  requireAuth,
  wrap((req, res) => {
    const blocked = new Set(req.user.blocked || []);
    if (req.body?.unblock) blocked.delete(req.params.userId);
    else blocked.add(req.params.userId);
    req.user.blocked = [...blocked];
    db.save();
    res.json({ blocked: req.user.blocked });
  }),
);

/* ------------------------------------------------------------------ */
/* chats                                                               */
/* ------------------------------------------------------------------ */

const summaries = (userId) =>
  db
    .chatsForUser(userId)
    .map((chat) => db.chatSummary(chat, userId))
    .sort((a, b) => (b.lastMessage?.createdAt || b.createdAt) - (a.lastMessage?.createdAt || a.createdAt));

app.get('/api/chats', requireAuth, (req, res) => {
  res.json({ chats: summaries(req.user.id), online: [...db.store.users].filter((u) => isOnline(u.id)).map((u) => u.id) });
});

app.post(
  '/api/chats',
  requireAuth,
  wrap((req, res) => {
    const { type = 'dm', userId, name, memberIds = [], about } = req.body || {};
    if (type === 'dm') {
      const target = db.userById(userId);
      if (!target) throw db.httpError(404, 'Gebruiker niet gevonden.');
      if ((target.blocked || []).includes(req.user.id)) throw db.httpError(403, 'Dit contact is niet beschikbaar.');
      const chat = db.getOrCreateDm(req.user.id, target.id);
      db.chatPrefs(req.user.id, chat.id).archived = false;
      db.save();
      syncChatRooms(io, chat);
      const summary = db.chatSummary(chat, req.user.id);
      emitToUser(io, target.id, 'chat:new', db.chatSummary(chat, target.id));
      res.json({ chat: summary });
      return;
    }
    const chat = db.createGroup({ name, memberIds, createdBy: req.user.id });
    if (typeof about === 'string') chat.about = about.slice(0, 200);
    db.save();
    syncChatRooms(io, chat);
    for (const memberId of chat.members) {
      if (memberId === req.user.id) continue;
      emitToUser(io, memberId, 'chat:new', db.chatSummary(chat, memberId));
    }
    res.json({ chat: db.chatSummary(chat, req.user.id) });
  }),
);

function loadChat(req, _res, next) {
  const chat = db.chatById(req.params.id || req.params.chatId);
  if (!chat) return next(db.httpError(404, 'Gesprek niet gevonden.'));
  if (!db.isMember(chat, req.user.id)) return next(db.httpError(403, 'Geen toegang tot dit gesprek.'));
  req.chat = chat;
  next();
}

app.get('/api/chats/:id', requireAuth, loadChat, (req, res) => {
  res.json({ chat: db.chatSummary(req.chat, req.user.id) });
});

app.patch(
  '/api/chats/:id',
  requireAuth,
  loadChat,
  wrap((req, res) => {
    const { name, avatar, about, disappearingHours, muted, pinned, archived, wallpaper } = req.body || {};
    if (req.chat.type === 'group') {
      if (typeof name === 'string' && name.trim()) req.chat.name = name.trim().slice(0, 60);
      if (typeof about === 'string') req.chat.about = about.slice(0, 200);
      if (typeof avatar === 'string' || avatar === null) req.chat.avatar = avatar;
      if (typeof disappearingHours === 'number') req.chat.disappearingHours = Math.max(0, Math.min(168, disappearingHours));
      db.save();
      for (const memberId of req.chat.members) {
        emitToUser(io, memberId, 'chat:update', db.chatSummary(req.chat, memberId));
      }
    }
    const prefs = db.chatPrefs(req.user.id, req.chat.id);
    if (typeof muted === 'boolean') prefs.muted = muted;
    if (typeof pinned === 'boolean') prefs.pinned = pinned;
    if (typeof archived === 'boolean') prefs.archived = archived;
    if (typeof wallpaper === 'string' || wallpaper === null) prefs.wallpaper = wallpaper;
    db.save();
    res.json({ chat: db.chatSummary(req.chat, req.user.id) });
  }),
);

app.post(
  '/api/chats/:id/members',
  requireAuth,
  loadChat,
  wrap((req, res) => {
    if (req.chat.type !== 'group') throw db.httpError(400, 'Alleen groepen hebben deelnemers.');
    const ids = (req.body?.memberIds || []).filter((id) => db.userById(id));
    req.chat.members = [...new Set([...req.chat.members, ...ids])];
    db.save();
    syncChatRooms(io, req.chat);
    for (const memberId of req.chat.members) {
      emitToUser(io, memberId, 'chat:update', db.chatSummary(req.chat, memberId));
    }
    res.json({ chat: db.chatSummary(req.chat, req.user.id) });
  }),
);

app.delete(
  '/api/chats/:id/members/:userId',
  requireAuth,
  loadChat,
  wrap((req, res) => {
    const target = req.params.userId;
    const isAdmin = (req.chat.admins || []).includes(req.user.id);
    if (target !== req.user.id && !isAdmin) throw db.httpError(403, 'Alleen beheerders kunnen deelnemers verwijderen.');
    req.chat.members = req.chat.members.filter((id) => id !== target);
    req.chat.admins = (req.chat.admins || []).filter((id) => id !== target);
    db.save();
    emitToUser(io, target, 'chat:removed', { chatId: req.chat.id });
    for (const memberId of req.chat.members) {
      emitToUser(io, memberId, 'chat:update', db.chatSummary(req.chat, memberId));
    }
    res.json({ ok: true });
  }),
);

app.post(
  '/api/chats/:id/admins',
  requireAuth,
  loadChat,
  wrap((req, res) => {
    if (!(req.chat.admins || []).includes(req.user.id)) throw db.httpError(403, 'Alleen beheerders kunnen dit.');
    const { userId, remove } = req.body || {};
    if (!req.chat.members.includes(userId)) throw db.httpError(400, 'Deelnemer niet gevonden.');
    const admins = new Set(req.chat.admins || []);
    if (remove) admins.delete(userId);
    else admins.add(userId);
    req.chat.admins = [...admins];
    db.save();
    for (const memberId of req.chat.members) {
      emitToUser(io, memberId, 'chat:update', db.chatSummary(req.chat, memberId));
    }
    res.json({ chat: db.chatSummary(req.chat, req.user.id) });
  }),
);

/* ------------------------------------------------------------------ */
/* berichten                                                           */
/* ------------------------------------------------------------------ */

app.get(
  '/api/chats/:id/messages',
  requireAuth,
  loadChat,
  wrap((req, res) => {
    const before = Number(req.query.before || 0);
    const limit = Math.min(200, Number(req.query.limit || 60));
    res.json(db.listMessages(req.chat.id, req.user.id, { before, limit }));
  }),
);

app.post(
  '/api/chats/:id/messages',
  requireAuth,
  loadChat,
  wrap((req, res) => {
    const { type = 'text', text = '', media = null, replyTo = null } = req.body || {};
    if (type === 'text' && !String(text).trim()) throw db.httpError(400, 'Bericht is leeg.');
    if (type !== 'text' && !media) throw db.httpError(400, 'Bijlage ontbreekt.');

    const chat = req.chat;
    const message = db.addMessage(chat, req.user.id, { type, text, media, replyTo });

    chat.reads = chat.reads || {};
    chat.reads[req.user.id] = message.createdAt;

    for (const memberId of chat.members) {
      if (memberId === req.user.id) continue;
      if (isOnline(memberId)) {
        message.deliveredTo.push(memberId);
      }
    }
    db.save();

    emitToChat(io, chat.id, 'message:new', {
      chatId: chat.id,
      message: db.publicMessage(message, req.user.id),
      forUserId: null,
    });
    for (const memberId of chat.members) {
      if (memberId === req.user.id) continue;
      emitToUser(io, memberId, 'message:new', {
        chatId: chat.id,
        message: db.publicMessage(message, memberId),
      });
      emitToUser(io, memberId, 'chat:activity', {
        chatId: chat.id,
        chat: db.chatSummary(chat, memberId),
      });
    }

    res.json({ message: db.publicMessage(message, req.user.id) });
  }),
);

function loadMessage(req, _res, next) {
  const message = db.messageById(req.params.messageId);
  if (!message) return next(db.httpError(404, 'Bericht niet gevonden.'));
  const chat = db.chatById(message.chatId);
  if (!db.isMember(chat, req.user.id)) return next(db.httpError(403, 'Geen toegang.'));
  req.message = message;
  req.chat = chat;
  next();
}

function broadcastMessage(message, chat) {
  for (const memberId of chat.members) {
    emitToUser(io, memberId, 'message:update', {
      chatId: message.chatId,
      message: db.publicMessage(message, memberId),
    });
  }
}

app.patch(
  '/api/messages/:messageId',
  requireAuth,
  loadMessage,
  wrap((req, res) => {
    const { text } = req.body || {};
    if (req.message.senderId !== req.user.id) throw db.httpError(403, 'Je kunt alleen je eigen bericht bewerken.');
    if (req.message.deleted) throw db.httpError(400, 'Dit bericht is verwijderd.');
    req.message.text = String(text || '').slice(0, 6000);
    req.message.editedAt = Date.now();
    db.save();
    broadcastMessage(req.message, req.chat);
    res.json({ message: db.publicMessage(req.message, req.user.id) });
  }),
);

app.delete(
  '/api/messages/:messageId',
  requireAuth,
  loadMessage,
  wrap((req, res) => {
    const scope = req.query.scope === 'all' ? 'all' : 'me';
    if (scope === 'all') {
      if (req.message.senderId !== req.user.id) throw db.httpError(403, 'Je kunt dit bericht niet voor iedereen verwijderen.');
      req.message.deleted = true;
      req.message.text = '';
      req.message.media = null;
    } else {
      req.message.deletedFor = [...new Set([...(req.message.deletedFor || []), req.user.id])];
    }
    db.save();
    broadcastMessage(req.message, req.chat);
    res.json({ ok: true, scope });
  }),
);

app.post(
  '/api/messages/:messageId/reactions',
  requireAuth,
  loadMessage,
  wrap((req, res) => {
    const emoji = String(req.body?.emoji || '').slice(0, 8);
    req.message.reactions = req.message.reactions || {};
    if (!emoji || req.message.reactions[req.user.id] === emoji) delete req.message.reactions[req.user.id];
    else req.message.reactions[req.user.id] = emoji;
    db.save();
    broadcastMessage(req.message, req.chat);
    res.json({ message: db.publicMessage(req.message, req.user.id) });
  }),
);

app.post(
  '/api/messages/:messageId/star',
  requireAuth,
  loadMessage,
  wrap((req, res) => {
    const starred = new Set(req.message.starredBy || []);
    if (starred.has(req.user.id)) starred.delete(req.user.id);
    else starred.add(req.user.id);
    req.message.starredBy = [...starred];
    db.save();
    res.json({ starred: req.message.starredBy.includes(req.user.id) });
  }),
);

app.post(
  '/api/chats/:id/read',
  requireAuth,
  loadChat,
  wrap((req, res) => {
    const at = Date.now();
    req.chat.reads = req.chat.reads || {};
    req.chat.reads[req.user.id] = at;
    for (const message of db.store.messages) {
      if (message.chatId !== req.chat.id || message.senderId === req.user.id) continue;
      if (message.createdAt > at) continue;
      message.readBy = message.readBy || [];
      if (!message.readBy.includes(req.user.id)) message.readBy.push(req.user.id);
    }
    db.save();
    emitToChat(io, req.chat.id, 'read', { chatId: req.chat.id, userId: req.user.id, at });
    res.json({ ok: true, at });
  }),
);

/* ------------------------------------------------------------------ */
/* zoeken & sterren                                                    */
/* ------------------------------------------------------------------ */

app.get('/api/search', requireAuth, (req, res) => {
  res.json({ results: db.searchMessages(req.user.id, req.query.q) });
});

app.get('/api/starred', requireAuth, (req, res) => {
  res.json({ results: db.starredMessages(req.user.id) });
});

/* ------------------------------------------------------------------ */
/* statusupdates                                                       */
/* ------------------------------------------------------------------ */

app.get('/api/statuses', requireAuth, (req, res) => {
  res.json({ feed: db.statusFeed(req.user.id) });
});

app.post(
  '/api/statuses',
  requireAuth,
  wrap((req, res) => {
    const { type = 'text', text = '', media = null, bg = null } = req.body || {};
    const status = db.addStatus(req.user.id, { type, text, media, bg });
    const payload = {
      id: status.id,
      type: status.type,
      text: status.text,
      media: status.media,
      bg: status.bg,
      createdAt: status.createdAt,
      viewed: false,
      viewers: 0,
      user: db.publicUser(req.user),
    };
    for (const contactId of db.contactIds(req.user.id)) emitToUser(io, contactId, 'status:new', payload);
    res.json({ status: payload });
  }),
);

app.post(
  '/api/statuses/:statusId/view',
  requireAuth,
  wrap((req, res) => {
    const status = db.store.statuses.find((s) => s.id === req.params.statusId);
    if (!status) throw db.httpError(404, 'Statusupdate niet gevonden.');
    if (!status.viewers.includes(req.user.id)) status.viewers.push(req.user.id);
    db.save();
    res.json({ ok: true, viewers: status.viewers.length });
  }),
);

app.delete(
  '/api/statuses/:statusId',
  requireAuth,
  wrap((req, res) => {
    const index = db.store.statuses.findIndex((s) => s.id === req.params.statusId && s.userId === req.user.id);
    if (index < 0) throw db.httpError(404, 'Statusupdate niet gevonden.');
    db.store.statuses.splice(index, 1);
    db.save();
    res.json({ ok: true });
  }),
);

/* ------------------------------------------------------------------ */
/* statisch + SPA fallback                                             */
/* ------------------------------------------------------------------ */

app.get('/api/health', (_req, res) => res.json({ ok: true, uptime: process.uptime() }));

if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { maxAge: '1h', index: false }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    res.sendFile(path.join(DIST, 'index.html'));
  });
}

app.use((req, res) => {
  res.status(404).json({ error: 'Niet gevonden.' });
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error('[api]', err);
  res.status(status).json({ error: err.message || 'Er ging iets mis.' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MessagePro draait op http://0.0.0.0:${PORT}`);
});
