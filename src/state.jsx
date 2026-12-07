import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { io } from 'socket.io-client';
import { api, getToken, setToken, uploadFile } from './api.js';
import { useCallManager } from './calls.js';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

export const DEFAULT_SETTINGS = {
  theme: 'dark',
  wallpaper: 'aurora',
  sendOnEnter: true,
  readReceipts: true,
  showLastSeen: true,
  notifications: true,
  sound: true,
};

const byCreated = (a, b) => a.createdAt - b.createdAt;

function upsertChat(list, chat) {
  const index = list.findIndex((c) => c.id === chat.id);
  const next = index >= 0 ? list.map((c) => (c.id === chat.id ? { ...c, ...chat } : c)) : [chat, ...list];
  return next.sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return (b.lastMessage?.createdAt || b.createdAt) - (a.lastMessage?.createdAt || a.createdAt);
  });
}

export function AppProvider({ children }) {
  const [token, setTokenState] = useState(() => getToken());
  const [me, setMe] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [booting, setBooting] = useState(() => Boolean(getToken()));
  const [chats, setChats] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [messagesByChat, setMessagesByChat] = useState({});
  const [hasMoreByChat, setHasMoreByChat] = useState({});
  const [activeChatId, setActiveChatId] = useState(null);
  const [online, setOnline] = useState({});
  const [typing, setTyping] = useState({});
  const [view, setView] = useState('chats');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [statusFeed, setStatusFeed] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [starred, setStarred] = useState([]);
  const [uploading, setUploading] = useState({});
  const [focusMessageId, setFocusMessageId] = useState(null);
  const [composerPrefill, setComposerPrefill] = useState(null);

  const socketRef = useRef(null);
  const activeRef = useRef(null);
  const openChatRef = useRef(null);
  const meRef = useRef(null);
  const chatsRef = useRef([]);
  const typingTimers = useRef(new Map());
  const typingSent = useRef(false);

  activeRef.current = activeChatId;
  meRef.current = me;
  chatsRef.current = chats;

  const notify = useCallback((message, tone = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3800);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      /* sessie al verlopen */
    }
    setToken(null);
    setTokenState(null);
    setMe(null);
    setChats([]);
    setContacts([]);
    setMessagesByChat({});
    setStatusFeed([]);
    setActiveChatId(null);
    setView('chats');
  }, []);

  const applySession = useCallback((payload) => {
    setToken(payload.token);
    setTokenState(payload.token);
    setMe(payload.user);
  }, []);

  /* ---------------------------- data laden ---------------------------- */

  const refreshChats = useCallback(async () => {
    const data = await api('/api/chats');
    setChats(data.chats);
    if (Array.isArray(data.online)) {
      setOnline((prev) => {
        const next = { ...prev };
        for (const id of data.online) next[id] = { ...(next[id] || {}), online: true };
        return next;
      });
    }
    return data.chats;
  }, []);

  const refreshContacts = useCallback(async () => {
    const data = await api('/api/contacts');
    setContacts(data.contacts);
    return data.contacts;
  }, []);

  const refreshStatuses = useCallback(async () => {
    const data = await api('/api/statuses');
    setStatusFeed(data.feed);
    return data.feed;
  }, []);

  const refreshAll = useCallback(async () => {
    const [chatList] = await Promise.all([refreshChats(), refreshContacts(), refreshStatuses()]);
    return chatList;
  }, [refreshChats, refreshContacts, refreshStatuses]);

  /* ---------------------------- sessie ---------------------------- */

  useEffect(() => {
    if (!token) {
      setBooting(false);
      return undefined;
    }
    let cancelled = false;
    setBooting(true);
    (async () => {
      try {
        const data = await api('/api/me');
        if (cancelled) return;
        setMe(data.user);
        setSettings({ ...DEFAULT_SETTINGS, ...(data.settings || {}) });
        await refreshAll();
      } catch (err) {
        if (cancelled) return;
        if (err.status === 401) {
          setToken(null);
          setTokenState(null);
          setMe(null);
        } else {
          notify(err.message || 'Kon niet verbinden met de server.', 'error');
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, refreshAll, notify]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme === 'light' ? 'light' : 'dark';
  }, [settings.theme]);

  /* ---------------------------- socket ---------------------------- */

  const patchMessage = useCallback((chatId, messageId, updater) => {
    setMessagesByChat((prev) => {
      const list = prev[chatId];
      if (!list) return prev;
      return { ...prev, [chatId]: list.map((m) => (m.id === messageId ? updater(m) : m)) };
    });
  }, []);

  const callManager = useCallManager(socketRef, notify);

  useEffect(() => {
    if (!me?.id) return undefined;
    const socket = io({
      auth: { token: getToken() },
      // Polling eerst: de hosting-edge weigert directe WebSocket-upgrades;
      // Socket.IO upgradet daarna alsnog wanneer dat wel ondersteund wordt.
      transports: ['polling', 'websocket'],
      reconnectionDelay: 800,
    });
    socketRef.current = socket;

    socket.on('ready', ({ online: ids = [] }) => {
      setOnline((prev) => {
        const next = { ...prev };
        for (const id of ids) next[id] = { ...(next[id] || {}), online: true };
        return next;
      });
    });

    socket.on('presence', ({ userId, online: isOn, lastSeen }) => {
      setOnline((prev) => ({ ...prev, [userId]: { online: Boolean(isOn), lastSeen } }));
    });

    socket.on('presence:list', (map) => {
      setOnline((prev) => ({ ...prev, ...map }));
    });

    socket.on('message:new', ({ chatId, message }) => {
      setMessagesByChat((prev) => {
        const list = prev[chatId];
        if (!list) return prev;
        if (list.some((m) => m.id === message.id)) return prev;
        const isMine = message.senderId === meRef.current?.id;
        const withoutTemp = isMine
          ? list.filter((m) => !(m.pending && m.senderId === message.senderId && m.text === message.text))
          : list;
        return { ...prev, [chatId]: [...withoutTemp, message].sort(byCreated) };
      });

      if (message.senderId !== meRef.current?.id) {
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === chatId
              ? {
                  ...chat,
                  lastMessage: message,
                  unread: chatId === activeRef.current ? 0 : (chat.unread || 0) + 1,
                }
              : chat,
          ),
        );
        if (chatId === activeRef.current && settingsRef.current.readReceipts !== false) {
          socket.emit('read', { chatId });
        }
        if (settingsRef.current.sound && typeof window !== 'undefined') {
          try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.frequency.value = 660;
            osc.type = 'sine';
            gain.gain.value = 0.03;
            osc.connect(gain).connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.09);
            osc.onended = () => ctx.close();
          } catch {
            /* audio geblokkeerd */
          }
        }

        if (settingsRef.current.notifications && chatId !== activeRef.current) {
          const chat = chatsRef.current.find((c) => c.id === chatId);
          const title = chat?.name || 'Nieuw bericht';
          const body =
            message.text ||
            (message.attachment?.name ? `Bijlage: ${message.attachment.name}` : 'Nieuw bericht');
          const granted =
            typeof window !== 'undefined' &&
            'Notification' in window &&
            window.Notification.permission === 'granted';
          if (granted) {
            try {
              const note = new window.Notification(title, {
                body,
                tag: `chat-${chatId}`,
                icon: chat?.avatar || meRef.current?.avatar || undefined,
                silent: Boolean(settingsRef.current.sound),
              });
              note.onclick = () => {
                window.focus();
                openChatRef.current?.(chatId);
                note.close();
              };
            } catch {
              /* meldingen geblokkeerd */
            }
          } else if (typeof document !== 'undefined' && document.hidden) {
            notify(`${title}: ${body}`);
          }
        }
      }
    });

    socket.on('message:update', ({ chatId, message }) => {
      setMessagesByChat((prev) => {
        const list = prev[chatId];
        if (!list) return prev;
        return { ...prev, [chatId]: list.map((m) => (m.id === message.id ? { ...m, ...message } : m)) };
      });
      setChats((prev) =>
        prev.map((chat) =>
          chat.id === chatId && chat.lastMessage?.id === message.id ? { ...chat, lastMessage: message } : chat,
        ),
      );
    });

    socket.on('read', ({ chatId, userId, at }) => {
      setChats((prev) =>
        prev.map((chat) => (chat.id === chatId ? { ...chat, reads: { ...chat.reads, [userId]: at } } : chat)),
      );
      setMessagesByChat((prev) => {
        const list = prev[chatId];
        if (!list) return prev;
        return {
          ...prev,
          [chatId]: list.map((m) =>
            m.senderId !== userId && m.createdAt <= at && !(m.readBy || []).includes(userId)
              ? { ...m, readBy: [...(m.readBy || []), userId] }
              : m,
          ),
        };
      });
    });

    socket.on('typing', ({ chatId, userId, isTyping }) => {
      setTyping((prev) => {
        const current = { ...(prev[chatId] || {}) };
        if (isTyping) current[userId] = Date.now();
        else delete current[userId];
        return { ...prev, [chatId]: current };
      });
      const key = `${chatId}:${userId}`;
      if (typingTimers.current.has(key)) window.clearTimeout(typingTimers.current.get(key));
      if (isTyping) {
        typingTimers.current.set(
          key,
          window.setTimeout(() => {
            setTyping((prev) => {
              const current = { ...(prev[chatId] || {}) };
              delete current[userId];
              return { ...prev, [chatId]: current };
            });
            typingTimers.current.delete(key);
          }, 4000),
        );
      }
    });

    socket.on('chat:new', (chat) => setChats((prev) => upsertChat(prev, chat)));
    socket.on('chat:update', (chat) => setChats((prev) => upsertChat(prev, chat)));
    socket.on('chat:activity', ({ chat }) => setChats((prev) => upsertChat(prev, chat)));
    socket.on('chat:removed', ({ chatId }) => {
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeRef.current === chatId) setActiveChatId(null);
    });
    socket.on('status:new', () => {
      refreshStatuses().catch(() => {});
    });

    socket.on('call:incoming', callManager.handlers.incoming);
    socket.on('call:accepted', callManager.handlers.accepted);
    socket.on('call:declined', callManager.handlers.declined);
    socket.on('call:busy', callManager.handlers.busy);
    socket.on('call:unavailable', callManager.handlers.unavailable);
    socket.on('call:ended', callManager.handlers.ended);
    socket.on('call:signal', callManager.handlers.signal);

    const ping = window.setInterval(() => socket.emit('presence:ping'), 45000);

    return () => {
      window.clearInterval(ping);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id]);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  /* ---------------------------- chats ---------------------------- */

  const loadMessages = useCallback(
    async (chatId, { before = 0 } = {}) => {
      const query = before ? `?before=${before}` : '';
      const data = await api(`/api/chats/${chatId}/messages${query}`);
      setMessagesByChat((prev) => {
        if (!before) return { ...prev, [chatId]: data.messages };
        const existing = prev[chatId] || [];
        const ids = new Set(existing.map((m) => m.id));
        return { ...prev, [chatId]: [...data.messages.filter((m) => !ids.has(m.id)), ...existing].sort(byCreated) };
      });
      setHasMoreByChat((prev) => ({ ...prev, [chatId]: data.hasMore }));
      return data.messages;
    },
    [],
  );

  const markRead = useCallback(
    async (chatId) => {
      setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unread: 0 } : c)));
      socketRef.current?.emit('read', { chatId });
      try {
        await api(`/api/chats/${chatId}/read`, { method: 'POST' });
      } catch {
        /* stil */
      }
    },
    [],
  );

  const openChat = useCallback(
    async (chatId, { messageId = null } = {}) => {
      setActiveChatId(chatId);
      setView('chats');
      setFocusMessageId(messageId);
      if (!messagesByChat[chatId]) {
        try {
          await loadMessages(chatId);
        } catch (err) {
          notify(err.message, 'error');
        }
      }
      markRead(chatId);
    },
    [messagesByChat, loadMessages, markRead, notify],
  );

  openChatRef.current = openChat;

  const loadMore = useCallback(
    async (chatId) => {
      const list = messagesByChat[chatId] || [];
      if (!list.length || !hasMoreByChat[chatId]) return;
      await loadMessages(chatId, { before: list[0].createdAt });
    },
    [messagesByChat, hasMoreByChat, loadMessages],
  );

  const sendMessage = useCallback(
    async (chatId, payload) => {
      const author = meRef.current;
      if (!author) return null;
      const tempId = `temp_${Date.now()}_${Math.random().toString(16).slice(2)}`;
      const optimistic = {
        id: tempId,
        chatId,
        senderId: author.id,
        type: payload.type || 'text',
        text: payload.text || '',
        media: payload.media || null,
        replyTo: payload.replyTo || null,
        createdAt: Date.now(),
        editedAt: null,
        deleted: false,
        starred: false,
        reactions: {},
        readBy: [],
        deliveredTo: [],
        pending: true,
      };
      setMessagesByChat((prev) => ({ ...prev, [chatId]: [...(prev[chatId] || []), optimistic].sort(byCreated) }));
      try {
        const data = await api(`/api/chats/${chatId}/messages`, {
          method: 'POST',
          body: {
            type: optimistic.type,
            text: optimistic.text,
            media: optimistic.media,
            replyTo: optimistic.replyTo,
          },
        });
        setMessagesByChat((prev) => {
          const list = (prev[chatId] || []).filter((m) => m.id !== tempId);
          if (list.some((m) => m.id === data.message.id)) return { ...prev, [chatId]: list };
          return { ...prev, [chatId]: [...list, data.message].sort(byCreated) };
        });
        setChats((prev) =>
          prev.map((chat) =>
            chat.id === chatId ? { ...chat, lastMessage: data.message, unread: 0 } : chat,
          ),
        );
        return data.message;
      } catch (err) {
        setMessagesByChat((prev) => ({
          ...prev,
          [chatId]: (prev[chatId] || []).map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m)),
        }));
        notify(err.message || 'Bericht kon niet worden verzonden.', 'error');
        return null;
      }
    },
    [notify],
  );

  const uploadAndSend = useCallback(
    async (chatId, file, { duration = 0, replyTo = null, text = '' } = {}) => {
      setUploading((prev) => ({ ...prev, [chatId]: { name: file.name, progress: 0 } }));
      try {
        const uploaded = await uploadFile(file, (progress) =>
          setUploading((prev) => ({ ...prev, [chatId]: { name: file.name, progress } })),
        );
        setUploading((prev) => {
          const next = { ...prev };
          delete next[chatId];
          return next;
        });
        const type =
          uploaded.kind === 'image'
            ? 'image'
            : uploaded.kind === 'video'
              ? 'video'
              : uploaded.kind === 'audio'
                ? 'audio'
                : 'file';
        return await sendMessage(chatId, {
          type,
          text,
          media: { ...uploaded, duration: duration || uploaded.duration || null },
          replyTo,
        });
      } catch (err) {
        setUploading((prev) => {
          const next = { ...prev };
          delete next[chatId];
          return next;
        });
        notify(err.message || 'Uploaden mislukt.', 'error');
        return null;
      }
    },
    [sendMessage, notify],
  );

  const emitTyping = useCallback((chatId, isTyping) => {
    if (!chatId || !socketRef.current) return;
    if (isTyping && !typingSent.current) {
      socketRef.current.emit('typing', { chatId, isTyping: true });
      typingSent.current = true;
    } else if (!isTyping && typingSent.current) {
      socketRef.current.emit('typing', { chatId, isTyping: false });
      typingSent.current = false;
    }
  }, []);

  const toggleReaction = useCallback(
    async (chatId, messageId, emoji) => {
      const list = messagesByChat[chatId] || [];
      const message = list.find((m) => m.id === messageId);
      if (!message) return;
      const mine = meRef.current?.id;
      const next = { ...(message.reactions || {}) };
      if (next[mine] === emoji) delete next[mine];
      else next[mine] = emoji;
      patchMessage(chatId, messageId, (m) => ({ ...m, reactions: next }));
      try {
        await api(`/api/messages/${messageId}/reactions`, { method: 'POST', body: { emoji } });
      } catch (err) {
        patchMessage(chatId, messageId, (m) => ({ ...m, reactions: message.reactions || {} }));
        notify(err.message, 'error');
      }
    },
    [messagesByChat, patchMessage, notify],
  );

  const editMessage = useCallback(
    async (chatId, messageId, text) => {
      patchMessage(chatId, messageId, (m) => ({ ...m, text, editedAt: Date.now() }));
      try {
        await api(`/api/messages/${messageId}`, { method: 'PATCH', body: { text } });
      } catch (err) {
        notify(err.message, 'error');
      }
    },
    [patchMessage, notify],
  );

  const deleteMessage = useCallback(
    async (chatId, messageId, scope = 'all') => {
      if (scope === 'all') {
        patchMessage(chatId, messageId, (m) => ({ ...m, deleted: true, text: '', media: null }));
      } else {
        setMessagesByChat((prev) => ({
          ...prev,
          [chatId]: (prev[chatId] || []).filter((m) => m.id !== messageId),
        }));
      }
      try {
        await api(`/api/messages/${messageId}?scope=${scope}`, { method: 'DELETE' });
      } catch (err) {
        notify(err.message, 'error');
      }
    },
    [patchMessage, notify],
  );

  const toggleStar = useCallback(
    async (chatId, messageId) => {
      patchMessage(chatId, messageId, (m) => ({ ...m, starred: !m.starred }));
      try {
        const data = await api(`/api/messages/${messageId}/star`, { method: 'POST' });
        patchMessage(chatId, messageId, (m) => ({ ...m, starred: data.starred }));
        if (view === 'starred') loadStarred();
      } catch (err) {
        notify(err.message, 'error');
      }
    },
    [patchMessage, notify, view],
  );

  const loadStarred = useCallback(async () => {
    try {
      const data = await api('/api/starred');
      setStarred(data.results);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  const search = useCallback(async (query) => {
    if (!query || query.trim().length < 2) {
      setSearchResults([]);
      return [];
    }
    setSearching(true);
    try {
      const data = await api(`/api/search?q=${encodeURIComponent(query.trim())}`);
      setSearchResults(data.results);
      return data.results;
    } catch {
      setSearchResults([]);
      return [];
    } finally {
      setSearching(false);
    }
  }, []);

  const startDm = useCallback(
    async (userId) => {
      const data = await api('/api/chats', { method: 'POST', body: { type: 'dm', userId } });
      setChats((prev) => upsertChat(prev, data.chat));
      await openChat(data.chat.id);
      return data.chat;
    },
    [openChat],
  );

  const createGroup = useCallback(
    async (name, memberIds) => {
      const data = await api('/api/chats', { method: 'POST', body: { type: 'group', name, memberIds } });
      setChats((prev) => upsertChat(prev, data.chat));
      await openChat(data.chat.id);
      notify(`Groep “${data.chat.name}” aangemaakt.`);
      return data.chat;
    },
    [openChat, notify],
  );

  const updateChat = useCallback(
    async (chatId, patch) => {
      const data = await api(`/api/chats/${chatId}`, { method: 'PATCH', body: patch });
      setChats((prev) => upsertChat(prev, data.chat));
      return data.chat;
    },
    [],
  );

  const addMembers = useCallback(
    async (chatId, memberIds) => {
      const data = await api(`/api/chats/${chatId}/members`, { method: 'POST', body: { memberIds } });
      setChats((prev) => upsertChat(prev, data.chat));
      return data.chat;
    },
    [],
  );

  const removeMember = useCallback(
    async (chatId, userId) => {
      await api(`/api/chats/${chatId}/members/${userId}`, { method: 'DELETE' });
      if (userId === meRef.current?.id) {
        setChats((prev) => prev.filter((c) => c.id !== chatId));
        if (activeRef.current === chatId) setActiveChatId(null);
      } else {
        const data = await api(`/api/chats/${chatId}`);
        setChats((prev) => upsertChat(prev, data.chat));
      }
    },
    [],
  );

  const setAdmin = useCallback(async (chatId, userId, remove = false) => {
    const data = await api(`/api/chats/${chatId}/admins`, { method: 'POST', body: { userId, remove } });
    setChats((prev) => upsertChat(prev, data.chat));
    return data.chat;
  }, []);

  const addContact = useCallback(
    async (username) => {
      await api('/api/contacts', { method: 'POST', body: { username } });
      await refreshContacts();
      notify('Contact toegevoegd.');
    },
    [refreshContacts, notify],
  );

  const removeContact = useCallback(
    async (userId) => {
      await api(`/api/contacts/${userId}`, { method: 'DELETE' });
      await refreshContacts();
    },
    [refreshContacts],
  );

  const blockUser = useCallback(
    async (userId, unblock = false) => {
      await api(`/api/contacts/${userId}/block`, { method: 'POST', body: { unblock } });
      await Promise.all([refreshContacts(), refreshChats()]);
      notify(unblock ? 'Contact gedeblokkeerd.' : 'Contact geblokkeerd.');
    },
    [refreshContacts, refreshChats, notify],
  );

  const updateProfile = useCallback(
    async (patch) => {
      const data = await api('/api/me', { method: 'PATCH', body: patch });
      setMe(data.user);
      notify('Profiel bijgewerkt.');
      return data.user;
    },
    [notify],
  );

  const updateSettings = useCallback(
    async (patch) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      try {
        const data = await api('/api/settings', { method: 'PATCH', body: patch });
        setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      } catch (err) {
        notify(err.message, 'error');
      }
    },
    [notify],
  );

  const postStatus = useCallback(
    async (payload) => {
      await api('/api/statuses', { method: 'POST', body: payload });
      await refreshStatuses();
      notify('Statusupdate geplaatst.');
    },
    [refreshStatuses, notify],
  );

  const viewStatus = useCallback(
    async (statusId) => {
      try {
        await api(`/api/statuses/${statusId}/view`, { method: 'POST' });
        setStatusFeed((prev) =>
          prev.map((group) => ({
            ...group,
            items: group.items.map((item) => (item.id === statusId ? { ...item, viewed: true } : item)),
          })),
        );
      } catch {
        /* stil */
      }
    },
    [],
  );

  const deleteStatus = useCallback(
    async (statusId) => {
      await api(`/api/statuses/${statusId}`, { method: 'DELETE' });
      await refreshStatuses();
    },
    [refreshStatuses],
  );

  const value = useMemo(
    () => ({
      token,
      me,
      settings,
      booting,
      chats,
      contacts,
      messagesByChat,
      hasMoreByChat,
      activeChatId,
      activeChat: chats.find((c) => c.id === activeChatId) || null,
      online,
      typing,
      view,
      setView,
      detailsOpen,
      setDetailsOpen,
      statusFeed,
      toasts,
      notify,
      searchResults,
      searching,
      starred,
      uploading,
      focusMessageId,
      setFocusMessageId,
      composerPrefill,
      setComposerPrefill,
      isOnline: (userId) => Boolean(online[userId]?.online),
      lastSeenOf: (userId) => online[userId]?.lastSeen || null,
      login: async (username, password) => {
        const data = await api('/api/auth/login', { method: 'POST', body: { username, password } });
        applySession(data);
      },
      register: async (payload) => {
        const data = await api('/api/auth/register', { method: 'POST', body: payload });
        applySession(data);
      },
      logout,
      refreshAll,
      refreshChats,
      refreshContacts,
      refreshStatuses,
      openChat,
      loadMessages,
      loadMore,
      markRead,
      sendMessage,
      uploadAndSend,
      emitTyping,
      toggleReaction,
      editMessage,
      deleteMessage,
      toggleStar,
      loadStarred,
      search,
      startDm,
      createGroup,
      updateChat,
      addMembers,
      removeMember,
      setAdmin,
      addContact,
      removeContact,
      blockUser,
      updateProfile,
      updateSettings,
      postStatus,
      viewStatus,
      deleteStatus,
      ...callManager,
    }),
    [
      token, me, settings, booting, chats, contacts, messagesByChat, hasMoreByChat, activeChatId,
      online, typing, view, detailsOpen, statusFeed, toasts, notify, searchResults, searching,
      starred, uploading, focusMessageId, composerPrefill, applySession, logout, refreshAll,
      refreshChats, refreshContacts, refreshStatuses, openChat, loadMessages, loadMore, markRead,
      sendMessage, uploadAndSend, emitTyping, toggleReaction, editMessage, deleteMessage,
      toggleStar, loadStarred, search, startDm, createGroup, updateChat, addMembers, removeMember,
      setAdmin, addContact, removeContact, blockUser, updateProfile, updateSettings, postStatus,
      viewStatus, deleteStatus, callManager,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
