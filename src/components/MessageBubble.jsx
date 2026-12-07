import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Download,
  FileText,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Reply,
  SmilePlus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import EmojiPicker from './EmojiPicker.jsx';
import { useApp } from '../state.jsx';
import { clock, formatBytes, formatDuration } from '../lib/time.js';
import { QUICK_REACTIONS } from '../lib/ui.js';

const URL_RE = /(https?:\/\/[^\s<]+)/g;

function Linkified({ text }) {
  const parts = String(text).split(URL_RE);
  return (
    <>
      {parts.map((part, index) =>
        URL_RE.test(part) ? (
          <a key={index} href={part} target="_blank" rel="noreferrer noopener">
            {part}
          </a>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function Ticks({ message }) {
  if (message.pending) return <Clock size={13} className="tick pending" />;
  if (message.failed) return <AlertCircle size={13} className="tick failed" />;
  if ((message.readBy || []).length > 0) return <CheckCheck size={14} className="tick read" />;
  if ((message.deliveredTo || []).length > 0) return <CheckCheck size={14} className="tick delivered" />;
  return <Check size={14} className="tick" />;
}

function AudioPlayer({ src, duration }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [current, setCurrent] = useState(0);
  const bars = useMemo(() => Array.from({ length: 32 }, (_, i) => 0.28 + Math.abs(Math.sin(i * 1.31)) * 0.72), []);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    } else {
      audio.pause();
      setPlaying(false);
    }
  };

  return (
    <div className="audio-bubble">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={(event) => {
          const audio = event.currentTarget;
          setCurrent(audio.currentTime);
          setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrent(0);
        }}
      />
      <button type="button" className="audio-play" onClick={toggle} aria-label={playing ? 'Pauzeren' : 'Afspelen'}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <div className="audio-wave" aria-hidden="true">
        {bars.map((height, index) => (
          <span
            key={index}
            className={`wave-bar ${index / bars.length <= progress ? 'active' : ''}`}
            style={{ height: `${Math.round(height * 22) + 4}px` }}
          />
        ))}
      </div>
      <span className="audio-time">{formatDuration(current || duration || 0)}</span>
    </div>
  );
}

export default function MessageBubble({
  message,
  chat,
  showSender = false,
  grouped = false,
  highlighted = false,
  onReply,
}) {
  const { me, chats, messagesByChat, toggleReaction, toggleStar, editMessage, deleteMessage } = useApp();
  const mine = message.senderId === me?.id;
  const [menuOpen, setMenuOpen] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.text || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!menuOpen && !reactOpen) return undefined;
    const onClick = (event) => {
      if (!wrapRef.current?.contains(event.target)) {
        setMenuOpen(false);
        setReactOpen(false);
        setConfirmDelete(false);
      }
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, [menuOpen, reactOpen]);

  const sender = useMemo(() => {
    if (!showSender && !grouped) return null;
    for (const item of chats) {
      const member = item.members?.find((m) => m.id === message.senderId);
      if (member) return member;
    }
    const found = (messagesByChat[chat.id] || []).find((m) => m.senderId === message.senderId);
    return found ? { id: message.senderId, name: 'Deelnemer' } : null;
  }, [chats, chat.id, grouped, message.senderId, messagesByChat, showSender]);

  const replyMessage = useMemo(() => {
    if (!message.replyTo) return null;
    const pool = messagesByChat[chat.id] || [];
    return pool.find((item) => item.id === message.replyTo.id) || message.replyTo;
  }, [message.replyTo, messagesByChat, chat.id]);

  const reactions = useMemo(() => {
    const map = new Map();
    for (const [userId, emoji] of Object.entries(message.reactions || {})) {
      const entry = map.get(emoji) || { emoji, count: 0, mine: false };
      entry.count += 1;
      if (userId === me?.id) entry.mine = true;
      map.set(emoji, entry);
    }
    return [...map.values()];
  }, [message.reactions, me?.id]);

  const saveEdit = async () => {
    const text = draft.trim();
    setEditing(false);
    if (text && text !== message.text) await editMessage(message.id, text);
    else setDraft(message.text || '');
  };

  const replySnippet = (() => {
    if (!replyMessage) return '';
    if (replyMessage.type === 'image') return '📷 Foto';
    if (replyMessage.type === 'video') return '🎬 Video';
    if (replyMessage.type === 'audio') return '🎙️ Spraakbericht';
    if (replyMessage.type === 'file') return `📎 ${replyMessage.media?.name || 'Bestand'}`;
    return replyMessage.text || '';
  })();

  const replyName = (() => {
    if (!replyMessage) return '';
    if (replyMessage.senderId === me?.id) return 'Jij';
    for (const item of chats) {
      const member = item.members?.find((m) => m.id === replyMessage.senderId);
      if (member) return member.name;
    }
    return 'Deelnemer';
  })();

  const isMedia = ['image', 'video'].includes(message.type);

  return (
    <div
      ref={wrapRef}
      className={`msg-row ${mine ? 'mine' : 'theirs'} ${grouped ? 'grouped' : ''} ${highlighted ? 'highlight' : ''}`}
      data-message-id={message.id}
    >
      {!mine && chat.type === 'group' && !grouped ? (
        <Avatar name={sender?.name || 'Deelnemer'} src={sender?.avatar} size={32} className="msg-avatar" />
      ) : null}
      {!mine && chat.type === 'group' && grouped ? <span className="msg-avatar-spacer" /> : null}

      <div className="bubble-wrap">
        <div className={`bubble ${message.type} ${message.deleted ? 'deleted' : ''} ${mine ? 'mine' : ''}`}>
          {replyMessage && !message.deleted ? (
            <button
              type="button"
              className="reply-quote"
              onClick={() => {
                const node = document.querySelector(`[data-message-id="${replyMessage.id}"]`);
                node?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                node?.classList.add('highlight');
                window.setTimeout(() => node?.classList.remove('highlight'), 1600);
              }}
            >
              <span className="reply-quote-name">{replyName}</span>
              <span className="reply-quote-text truncate">{replySnippet}</span>
            </button>
          ) : null}

          {!mine && showSender && !message.deleted ? (
            <span className="bubble-sender">{sender?.name || 'Deelnemer'}</span>
          ) : null}

          {message.deleted ? (
            <span className="bubble-deleted">Dit bericht is verwijderd</span>
          ) : editing ? (
            <div className="edit-box">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    saveEdit();
                  }
                  if (event.key === 'Escape') {
                    setEditing(false);
                    setDraft(message.text || '');
                  }
                }}
                rows={2}
                autoFocus
              />
              <div className="edit-actions">
                <button type="button" className="btn ghost sm" onClick={() => setEditing(false)}>
                  Annuleren
                </button>
                <button type="button" className="btn primary sm" onClick={saveEdit}>
                  Opslaan
                </button>
              </div>
            </div>
          ) : (
            <>
              {message.type === 'image' && message.media?.url ? (
                <button type="button" className="bubble-media" onClick={() => setLightbox(true)}>
                  <img src={message.media.url} alt={message.media.name || 'Afbeelding'} loading="lazy" />
                </button>
              ) : null}

              {message.type === 'video' && message.media?.url ? (
                <video className="bubble-video" src={message.media.url} controls preload="metadata" />
              ) : null}

              {message.type === 'audio' && message.media?.url ? (
                <AudioPlayer src={message.media.url} duration={message.media.duration} />
              ) : null}

              {message.type === 'file' && message.media?.url ? (
                <a className="file-card" href={message.media.url} target="_blank" rel="noreferrer noopener" download>
                  <span className="file-icon">
                    <FileText size={18} />
                  </span>
                  <span className="file-meta">
                    <span className="file-name truncate">{message.media.name || 'Bestand'}</span>
                    <span className="file-size">{formatBytes(message.media.size || 0)}</span>
                  </span>
                  <Download size={16} className="file-download" />
                </a>
              ) : null}

              {message.text ? (
                <p className={`bubble-text ${isMedia ? 'caption' : ''}`}>
                  <Linkified text={message.text} />
                </p>
              ) : null}
            </>
          )}

          <span className="bubble-meta">
            {message.starred ? <Star size={11} className="star-mark" /> : null}
            <span>{clock(message.createdAt)}</span>
            {message.editedAt ? <span className="edited-mark">bewerkt</span> : null}
            {mine ? <Ticks message={message} /> : null}
          </span>
        </div>

        {reactions.length > 0 ? (
          <div className="msg-reactions">
            {reactions.map((entry) => (
              <button
                key={entry.emoji}
                type="button"
                className={`reaction-chip ${entry.mine ? 'mine' : ''}`}
                onClick={() => toggleReaction(message.id, entry.emoji)}
              >
                <span>{entry.emoji}</span>
                {entry.count > 1 ? <span className="reaction-count">{entry.count}</span> : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {!message.deleted ? (
        <div className="msg-tools">
          <button
            type="button"
            className="tool-btn"
            onClick={() => {
              setReactOpen((value) => !value);
              setMenuOpen(false);
            }}
            aria-label="Reageren"
            title="Reageren"
          >
            <SmilePlus size={15} />
          </button>
          <button type="button" className="tool-btn" onClick={() => onReply?.(message)} aria-label="Antwoorden" title="Antwoorden">
            <Reply size={15} />
          </button>
          <button
            type="button"
            className="tool-btn"
            onClick={() => {
              setMenuOpen((value) => !value);
              setReactOpen(false);
            }}
            aria-label="Meer opties"
            title="Meer opties"
          >
            <MoreVertical size={15} />
          </button>

          {reactOpen ? (
            <div className="quick-reactions glass">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    toggleReaction(message.id, emoji);
                    setReactOpen(false);
                  }}
                >
                  {emoji}
                </button>
              ))}
              <div className="quick-more">
                <EmojiPicker
                  compact
                  onPick={(emoji) => {
                    toggleReaction(message.id, emoji);
                    setReactOpen(false);
                  }}
                />
              </div>
            </div>
          ) : null}

          {menuOpen ? (
            <div className="ctx-menu glass">
              <button
                type="button"
                onClick={() => {
                  toggleStar(message.id);
                  setMenuOpen(false);
                }}
              >
                <Star size={15} /> {message.starred ? 'Ster verwijderen' : 'Bericht sterren'}
              </button>
              {message.text ? (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(message.text).catch(() => {});
                    setMenuOpen(false);
                  }}
                >
                  <Copy size={15} /> Kopiëren
                </button>
              ) : null}
              {mine && message.type === 'text' ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    setMenuOpen(false);
                  }}
                >
                  <Pencil size={15} /> Bewerken
                </button>
              ) : null}
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (mine && chat.type === 'group') setConfirmDelete(true);
                  else deleteMessage(message.id, 'me');
                }}
              >
                <Trash2 size={15} /> Verwijderen
              </button>
              {confirmDelete ? (
                <div className="ctx-submenu">
                  <button
                    type="button"
                    onClick={() => {
                      deleteMessage(message.id, 'all');
                      setConfirmDelete(false);
                      setMenuOpen(false);
                    }}
                  >
                    Voor iedereen
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteMessage(message.id, 'me');
                      setConfirmDelete(false);
                      setMenuOpen(false);
                    }}
                  >
                    Alleen voor mij
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {lightbox ? (
        <div className="lightbox" role="presentation" onClick={() => setLightbox(false)}>
          <button type="button" className="lightbox-close" onClick={() => setLightbox(false)} aria-label="Sluiten">
            <X size={22} />
          </button>
          <img src={message.media?.url} alt={message.media?.name || 'Afbeelding'} onClick={(event) => event.stopPropagation()} />
        </div>
      ) : null}
    </div>
  );
}
