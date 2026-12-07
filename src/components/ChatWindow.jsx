import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Info,
  MessagesSquare,
  Phone,
  Search,
  Users,
  Video,
  X,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import Composer from './Composer.jsx';
import MessageBubble from './MessageBubble.jsx';
import { useApp } from '../state.jsx';
import { clock, dayLabel, lastSeenLabel } from '../lib/time.js';

function sameDay(a, b) {
  const d1 = new Date(a);
  const d2 = new Date(b);
  return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
}

export default function ChatWindow() {
  const {
    activeChat,
    messagesByChat,
    hasMoreByChat,
    me,
    typing,
    isOnline,
    lastSeenOf,
    markRead,
    loadMore,
    openChat,
    setDetailsOpen,
    detailsOpen,
    focusMessageId,
    setFocusMessageId,
    startCall,
    setView,
    notify,
  } = useApp();

  const [replyTo, setReplyTo] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatQuery, setChatQuery] = useState('');

  const scrollRef = useRef(null);
  const bottomRef = useRef(null);

  const chatId = activeChat?.id;
  const messages = useMemo(() => messagesByChat[chatId] || [], [messagesByChat, chatId]);

  useEffect(() => {
    setReplyTo(null);
    setSearchOpen(false);
    setChatQuery('');
  }, [chatId]);

  useEffect(() => {
    if (!chatId) return;
    markRead(chatId);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatId, markRead]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const last = messages[messages.length - 1];
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 260;
    if (nearBottom || last?.senderId === me?.id) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      if (last && last.senderId !== me?.id) markRead(chatId);
    }
  }, [messages.length, chatId, markRead, me?.id]);

  useEffect(() => {
    if (!focusMessageId) return;
    const node = document.querySelector(`[data-message-id="${focusMessageId}"]`);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.classList.add('highlight');
      window.setTimeout(() => node.classList.remove('highlight'), 1800);
    }
    setFocusMessageId(null);
  }, [focusMessageId, setFocusMessageId, messages.length]);

  if (!activeChat) {
    return (
      <section className="chat-pane empty">
        <div className="chat-empty">
          <div className="chat-empty-mark">
            <MessagesSquare size={30} />
          </div>
          <h2 className="serif">Kies een gesprek</h2>
          <p>
            Selecteer een gesprek in de lijst of start een nieuw gesprek met een contact. Je berichten
            verschijnen hier in realtime.
          </p>
        </div>
      </section>
    );
  }

  const typingUsers = Object.keys(typing[activeChat.id] || {}).filter((id) => id !== me?.id);
  const otherOnline = activeChat.other ? isOnline(activeChat.other.id) : false;
  const otherLastSeen = activeChat.other ? lastSeenOf(activeChat.other.id) || activeChat.other.lastSeen : null;

  const subtitle =
    typingUsers.length > 0
      ? `${typingUsers
          .map((id) => activeChat.members?.find((m) => m.id === id)?.name?.split(' ')[0] || 'Iemand')
          .join(', ')} ${typingUsers.length > 1 ? 'typen' : 'typt'}…`
      : activeChat.type === 'dm'
        ? lastSeenLabel(otherLastSeen, otherOnline)
        : `${activeChat.members?.length || 0} deelnemers`;

  const matches = chatQuery.trim()
    ? messages.filter((message) =>
        `${message.text || ''}`.toLowerCase().includes(chatQuery.trim().toLowerCase()),
      )
    : [];

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop < 80 && hasMoreByChat[chatId]) loadMore(chatId);
  };

  const callDisabled = activeChat.type !== 'dm';

  return (
    <section className="chat-pane">
      <header className="chat-header">
        <button type="button" className="icon-btn back-btn" onClick={() => openChat(null)} aria-label="Terug">
          <ChevronLeft size={20} />
        </button>

        <button type="button" className="chat-header-id" onClick={() => setDetailsOpen(!detailsOpen)}>
          <Avatar
            name={activeChat.name}
            src={activeChat.avatar}
            size={42}
            showPresence={activeChat.type === 'dm'}
            online={otherOnline}
          />
          <span className="chat-header-info">
            <span className="chat-title truncate">
              {activeChat.name}
              {activeChat.type === 'group' ? <Users size={13} className="inline-icon" /> : null}
            </span>
            <span className={`chat-sub truncate ${typingUsers.length ? 'typing' : ''}`}>{subtitle}</span>
          </span>
        </button>

        <div className="header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSearchOpen((value) => !value)}
            aria-label="Zoeken in gesprek"
            title="Zoeken in gesprek"
          >
            <Search size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() =>
              callDisabled
                ? notify('Bellen is beschikbaar in één-op-één gesprekken.', 'info')
                : startCall(activeChat.other, 'audio')
            }
            aria-label="Bellen"
            title="Bellen"
          >
            <Phone size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() =>
              callDisabled
                ? notify('Videobellen is beschikbaar in één-op-één gesprekken.', 'info')
                : startCall(activeChat.other, 'video')
            }
            aria-label="Videobellen"
            title="Videobellen"
          >
            <Video size={18} />
          </button>
          <button
            type="button"
            className={`icon-btn ${detailsOpen ? 'active' : ''}`}
            onClick={() => setDetailsOpen(!detailsOpen)}
            aria-label="Gespreksinfo"
            title="Gespreksinfo"
          >
            <Info size={18} />
          </button>
        </div>
      </header>

      {searchOpen ? (
        <div className="chat-search-bar">
          <Search size={16} />
          <input
            value={chatQuery}
            onChange={(event) => setChatQuery(event.target.value)}
            placeholder="Zoek in dit gesprek"
            autoFocus
            aria-label="Zoek in gesprek"
          />
          <button type="button" className="icon-btn" onClick={() => setSearchOpen(false)} aria-label="Sluiten">
            <X size={16} />
          </button>
        </div>
      ) : null}

      {searchOpen && chatQuery.trim() ? (
        <div className="chat-search-results">
          {matches.length === 0 ? (
            <p className="muted small">Geen berichten gevonden.</p>
          ) : (
            matches.slice(-12).reverse().map((message) => (
              <button
                key={message.id}
                type="button"
                className="result-item"
                onClick={() => {
                  const node = document.querySelector(`[data-message-id="${message.id}"]`);
                  node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  node?.classList.add('highlight');
                  window.setTimeout(() => node?.classList.remove('highlight'), 1600);
                }}
              >
                <span className="result-chat">{clock(message.createdAt)}</span>
                <span className="result-text truncate">{message.text}</span>
              </button>
            ))
          )}
        </div>
      ) : null}

      <div className="messages" ref={scrollRef} onScroll={onScroll}>
        {hasMoreByChat[chatId] ? (
          <div className="load-more">
            <button type="button" className="btn ghost sm" onClick={() => loadMore(chatId)}>
              Eerdere berichten laden
            </button>
          </div>
        ) : null}

        {messages.length === 0 ? (
          <div className="conversation-start">
            <Avatar name={activeChat.name} src={activeChat.avatar} size={64} />
            <h3 className="serif">{activeChat.name}</h3>
            <p>
              {activeChat.type === 'group'
                ? 'Dit is het begin van de groep. Stuur het eerste bericht.'
                : `Stuur een bericht om het gesprek met ${activeChat.name} te starten.`}
            </p>
          </div>
        ) : null}

        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const showDay = !previous || !sameDay(previous.createdAt, message.createdAt);
          const grouped =
            !showDay && previous && previous.senderId === message.senderId && message.createdAt - previous.createdAt < 5 * 60 * 1000;
          return (
            <div key={message.id}>
              {showDay ? (
                <div className="day-divider">
                  <span>{dayLabel(message.createdAt)}</span>
                </div>
              ) : null}
              <MessageBubble
                message={message}
                chat={activeChat}
                showSender={activeChat.type === 'group' && (!previous || previous.senderId !== message.senderId)}
                grouped={Boolean(grouped)}
                onReply={setReplyTo}
              />
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {typingUsers.length > 0 ? (
        <div className="typing-strip">
          <span className="typing-dots">
            <i />
            <i />
            <i />
          </span>
          {typingUsers
            .map((id) => activeChat.members?.find((m) => m.id === id)?.name?.split(' ')[0] || 'Iemand')
            .join(', ')}{' '}
          {typingUsers.length > 1 ? 'typen' : 'typt'}…
        </div>
      ) : null}

      <Composer chat={activeChat} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} />
    </section>
  );
}
