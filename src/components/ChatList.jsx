import { useEffect, useMemo, useState } from 'react';
import { MessageSquarePlus, Pin, Search, Users, VolumeX, X } from 'lucide-react';
import Avatar from './Avatar.jsx';
import NewChatModal from './NewChatModal.jsx';
import { useApp } from '../state.jsx';
import { listTime } from '../lib/time.js';

function previewOf(chat, me, nameOf) {
  const message = chat.lastMessage;
  if (!message) return chat.type === 'group' ? 'Nieuwe groep · nodig deelnemers uit' : 'Nog geen berichten';
  const mine = message.senderId === me?.id;
  let sender = '';
  if (chat.type === 'group') sender = `${mine ? 'Jij' : nameOf(message.senderId)}: `;
  else if (mine) sender = 'Jij: ';
  if (message.deleted) return `${sender}dit bericht is verwijderd`;
  if (message.type === 'image') return `${sender}📷 Foto`;
  if (message.type === 'video') return `${sender}🎬 Video`;
  if (message.type === 'audio') return `${sender}🎙️ Spraakbericht`;
  if (message.type === 'file') return `${sender}📎 ${message.media?.name || 'Bestand'}`;
  return `${sender}${message.text}`;
}

export default function ChatList({ query, setQuery }) {
  const {
    chats,
    me,
    activeChatId,
    openChat,
    typing,
    isOnline,
    search,
    searchResults,
    searching,
    refreshChats,
  } = useApp();

  const [filter, setFilter] = useState('all');
  const [creating, setCreating] = useState(false);
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (!query || query.trim().length < 2) {
      setResults([]);
      return undefined;
    }
    const timer = window.setTimeout(async () => {
      const found = await search(query);
      setResults(found || []);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query, search]);

  useEffect(() => {
    refreshChats().catch(() => {});
  }, [refreshChats]);

  const nameOf = (userId) => {
    for (const chat of chats) {
      const member = chat.members?.find((m) => m.id === userId);
      if (member) return member.name;
    }
    return 'Onbekend';
  };

  const visible = useMemo(() => {
    const term = (query || '').trim().toLowerCase();
    return chats
      .filter((chat) => (filter === 'unread' ? chat.unread > 0 : true))
      .filter((chat) => (filter === 'groups' ? chat.type === 'group' : true))
      .filter((chat) =>
        term.length < 2
          ? true
          : chat.name.toLowerCase().includes(term) ||
            (chat.lastMessage?.text || '').toLowerCase().includes(term),
      );
  }, [chats, filter, query]);

  const totalUnread = chats.reduce((total, chat) => total + (chat.unread || 0), 0);

  return (
    <section className="list-pane">
      <div className="list-head">
        <div className="list-head-row">
          <div>
            <p className="eyebrow">MessagePro</p>
            <h2 className="list-title serif">Berichten</h2>
          </div>
          <button
            type="button"
            className="icon-btn solid"
            onClick={() => setCreating(true)}
            aria-label="Nieuw gesprek"
            title="Nieuw gesprek"
          >
            <MessageSquarePlus size={19} />
          </button>
        </div>

        <div className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Zoek gesprekken of berichten"
            aria-label="Zoeken"
          />
          {query ? (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Wissen">
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="filter-row">
          <button type="button" className={`chip ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
            Alle
            {totalUnread > 0 ? <span className="chip-count">{totalUnread}</span> : null}
          </button>
          <button type="button" className={`chip ${filter === 'unread' ? 'active' : ''}`} onClick={() => setFilter('unread')}>
            Ongelezen
          </button>
          <button type="button" className={`chip ${filter === 'groups' ? 'active' : ''}`} onClick={() => setFilter('groups')}>
            Groepen
          </button>
        </div>
      </div>

      <div className="list-scroll">
        {results.length > 0 && (
          <div className="search-results">
            <p className="section-label">
              {searching ? 'Zoeken…' : `${results.length} bericht${results.length === 1 ? '' : 'en'}`}
            </p>
            {results.map((result) => (
              <button
                key={result.message.id}
                type="button"
                className="result-item"
                onClick={() => {
                  openChat(result.message.chatId, { messageId: result.message.id });
                  setQuery('');
                }}
              >
                <span className="result-chat">{result.chatLabel}</span>
                <span className="result-text truncate">{result.message.text || 'Bijlage'}</span>
              </button>
            ))}
          </div>
        )}

        {visible.length === 0 ? (
          <div className="empty-state">
            <div className="empty-mark">
              <Search size={22} />
            </div>
            <p className="empty-title">Geen gesprekken gevonden</p>
            <p className="empty-text">
              Start een nieuw gesprek of nodig iemand uit via gebruikersnaam.
            </p>
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              Nieuw gesprek
            </button>
          </div>
        ) : (
          visible.map((chat) => {
            const typingUsers = Object.keys(typing[chat.id] || {}).filter((id) => id !== me?.id);
            const lastSeen = chat.other ? chat.reads?.[chat.other.id] : null;
            const unread = chat.unread || 0;
            return (
              <button
                key={chat.id}
                type="button"
                className={`chat-item ${chat.id === activeChatId ? 'active' : ''} ${unread > 0 ? 'has-unread' : ''}`}
                onClick={() => openChat(chat.id)}
              >
                <Avatar
                  name={chat.name}
                  src={chat.avatar}
                  size={50}
                  showPresence={chat.type === 'dm'}
                  online={chat.other ? isOnline(chat.other.id) : false}
                />
                <div className="chat-item-body">
                  <div className="chat-item-top">
                    <span className="chat-item-name truncate">
                      {chat.type === 'group' && <Users size={13} className="inline-icon" />}
                      {chat.name}
                      {chat.pinned && <Pin size={12} className="inline-icon muted-icon" />}
                    </span>
                    <span className="chat-item-time">{listTime(chat.lastMessage?.createdAt || chat.createdAt)}</span>
                  </div>
                  <div className="chat-item-preview">
                    {typingUsers.length > 0 ? (
                      <span className="typing-inline">
                        {chat.type === 'group' ? `${nameOf(typingUsers[0])} typt` : 'typt'}…
                      </span>
                    ) : (
                      <span className={`truncate ${unread > 0 ? 'strong' : ''}`}>{previewOf(chat, me, nameOf)}</span>
                    )}
                    <span className="chat-item-meta">
                      {chat.muted && <VolumeX size={13} className="muted-icon" />}
                      {unread > 0 && <span className="unread-badge">{unread > 99 ? '99+' : unread}</span>}
                    </span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {creating ? <NewChatModal onClose={() => setCreating(false)} /> : null}
    </section>
  );
}
