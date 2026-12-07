import {
  store,
  save,
  sessionUser,
  userById,
  chatById,
  chatsForUser,
  isMember,
  messageById,
  touchLastSeen,
  settingsFor,
} from './store.js';

/** userId -> Set<socketId> */
export const online = new Map();

export const isOnline = (userId) => (online.get(userId)?.size || 0) > 0;

export function emitToUser(io, userId, event, payload) {
  io.to(`user:${userId}`).emit(event, payload);
}

export function emitToChat(io, chatId, event, payload) {
  io.to(`chat:${chatId}`).emit(event, payload);
}

/** Zorg dat alle sockets van de leden in de chatroom zitten. */
export function syncChatRooms(io, chat) {
  for (const memberId of chat.members) {
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data?.userId === memberId) socket.join(`chat:${chat.id}`);
    }
  }
}

export function deliverPresence(io, userId) {
  io.emit('presence', { userId, online: isOnline(userId), lastSeen: userById(userId)?.lastSeen || null });
}

export function attachRealtime(io) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    const user = sessionUser(token);
    if (!user) return next(new Error('unauthorized'));
    socket.data.userId = user.id;
    next();
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    socket.join(`user:${userId}`);
    for (const chat of chatsForUser(userId)) socket.join(`chat:${chat.id}`);

    const sockets = online.get(userId) || new Set();
    const cameOnline = sockets.size === 0;
    sockets.add(socket.id);
    online.set(userId, sockets);
    touchLastSeen(userId);

    if (cameOnline) deliverPresence(io, userId);
    socket.emit('ready', { userId, online: [...online.keys()] });

    /* ---------------- typen ---------------- */
    socket.on('typing', ({ chatId, isTyping } = {}) => {
      const chat = chatById(chatId);
      if (!isMember(chat, userId)) return;
      socket.to(`chat:${chatId}`).emit('typing', { chatId, userId, isTyping: Boolean(isTyping) });
    });

    /* ---------------- gelezen ---------------- */
    socket.on('read', ({ chatId } = {}) => {
      const chat = chatById(chatId);
      if (!isMember(chat, userId)) return;
      const at = Date.now();
      chat.reads = chat.reads || {};
      chat.reads[userId] = at;
      for (const message of store.messages) {
        if (message.chatId !== chatId || message.senderId === userId) continue;
        if (message.createdAt > at) continue;
        message.readBy = message.readBy || [];
        if (!message.readBy.includes(userId)) message.readBy.push(userId);
      }
      save();
      emitToChat(io, chatId, 'read', { chatId, userId, at });
    });

    /* ---------------- aanwezigheid pollen ---------------- */
    socket.on('presence:ping', () => {
      touchLastSeen(userId);
      deliverPresence(io, userId);
    });

    socket.on('presence:query', (ids = []) => {
      const list = Array.isArray(ids) ? ids.slice(0, 200) : [];
      socket.emit(
        'presence:list',
        list.reduce((acc, id) => {
          acc[id] = { online: isOnline(id), lastSeen: userById(id)?.lastSeen || null };
          return acc;
        }, {}),
      );
    });

    /* ---------------- oproepen (WebRTC signalering) ---------------- */
    const relay = (event) => (payload = {}) => {
      const { toUserId } = payload;
      if (!toUserId || !userById(toUserId)) return;
      emitToUser(io, toUserId, event, { ...payload, fromUserId: userId });
    };

    socket.on('call:invite', (payload = {}) => {
      const target = userById(payload.toUserId);
      if (!target) return;
      if (!isOnline(target.id)) {
        emitToUser(io, userId, 'call:unavailable', { toUserId: target.id });
        return;
      }
      emitToUser(io, target.id, 'call:incoming', {
        callId: payload.callId,
        fromUserId: userId,
        from: {
          id: userId,
          name: userById(userId)?.name,
          avatar: userById(userId)?.avatar,
          username: userById(userId)?.username,
        },
        media: payload.media || 'audio',
        chatId: payload.chatId || null,
      });
    });

    socket.on('call:accept', relay('call:accepted'));
    socket.on('call:decline', relay('call:declined'));
    socket.on('call:busy', relay('call:busy'));
    socket.on('call:end', relay('call:ended'));
    socket.on('call:signal', relay('call:signal'));

    /* ---------------- verbinding weg ---------------- */
    socket.on('disconnect', () => {
      const set = online.get(userId);
      if (!set) return;
      set.delete(socket.id);
      if (set.size === 0) {
        online.delete(userId);
        touchLastSeen(userId);
        deliverPresence(io, userId);
      }
    });
  });
}

export function recipientIsOnline(userId) {
  return isOnline(userId);
}

export function privacyAllowsLastSeen(userId) {
  return settingsFor(userId).showLastSeen !== false;
}
