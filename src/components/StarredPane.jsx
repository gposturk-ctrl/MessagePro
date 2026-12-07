import { useEffect, useMemo } from 'react';
import { MessageSquare, Star } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { useApp } from '../state.jsx';
import { listTime } from '../lib/time.js';

function unwrap(entry) {
  if (!entry) return null;
  if (entry.message) return { message: entry.message, chat: entry.chat, label: entry.chatLabel };
  return { message: entry, chat: entry.chat || null, label: entry.chatLabel || null };
}

export default function StarredPane() {
  const { starred, loadStarred, openChat, chats, me, toggleStar } = useApp();

  useEffect(() => {
    loadStarred();
  }, [loadStarred]);

  const rows = useMemo(() => (starred || []).map(unwrap).filter(Boolean), [starred]);

  return (
    <section className="list-pane">
      <div className="list-head">
        <div className="list-head-row">
          <div>
            <p className="eyebrow">Bewaard</p>
            <h2 className="list-title serif">Sterberichten</h2>
          </div>
        </div>
      </div>

      <div className="list-scroll">
        {rows.length === 0 ? (
          <div className="empty-state slim">
            <div className="empty-mark">
              <Star size={22} />
            </div>
            <p className="empty-title">Nog geen sterberichten</p>
            <p className="empty-text">
              Houd een bericht vast en kies “Ster” om het hier te bewaren.
            </p>
          </div>
        ) : (
          rows.map(({ message, chat, label }) => {
            const chatMeta = chat || chats.find((item) => item.id === message.chatId);
            const title = chatMeta?.name || label || 'Gesprek';
            return (
              <button
                key={message.id}
                type="button"
                className="star-row"
                onClick={() => openChat(message.chatId, message.id)}
              >
                <Avatar name={title} src={chatMeta?.avatar} size={40} />
                <span className="star-body">
                  <span className="star-top">
                    <strong className="truncate">{title}</strong>
                    <span className="muted small">{listTime(message.createdAt)}</span>
                  </span>
                  <span className="star-text truncate">
                    {message.senderId === me?.id ? 'Jij: ' : ''}
                    {message.text || (message.type === 'image' ? '📷 Foto' : message.type === 'audio' ? '🎙️ Spraakbericht' : '📎 Bijlage')}
                  </span>
                </span>
                <span
                  className="tool-btn gold"
                  role="button"
                  tabIndex={0}
                  title="Ster verwijderen"
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleStar(message.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.stopPropagation();
                      toggleStar(message.id);
                    }
                  }}
                >
                  <Star size={15} fill="currentColor" />
                </span>
              </button>
            );
          })
        )}
        <p className="list-foot muted small">
          <MessageSquare size={13} /> Sterberichten blijven bewaard, ook als je ze in het gesprek verwijdert.
        </p>
      </div>
    </section>
  );
}
