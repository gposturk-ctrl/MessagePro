import { useMemo, useState } from 'react';
import {
  Ban,
  Bell,
  BellOff,
  Crown,
  Image as ImageIcon,
  LogOut,
  Phone,
  Pin,
  Plus,
  ShieldCheck,
  Timer,
  Trash2,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import Modal from './Modal.jsx';
import { useApp } from '../state.jsx';
import { lastSeenLabel } from '../lib/time.js';

const DISAPPEARING = [
  { value: 0, label: 'Uit' },
  { value: 24, label: '24 uur' },
  { value: 168, label: '7 dagen' },
  { value: 720, label: '30 dagen' },
];

export default function DetailsPanel() {
  const {
    activeChat,
    messagesByChat,
    me,
    setDetailsOpen,
    updateChat,
    removeMember,
    addMembers,
    setAdmin,
    blockUser,
    contacts,
    isOnline,
    lastSeenOf,
    startCall,
    notify,
    refreshChats,
  } = useApp();

  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState([]);

  if (!activeChat) return null;

  const messages = messagesByChat[activeChat.id] || [];
  const media = useMemo(
    () => messages.filter((m) => m.media && ['image', 'video'].includes(m.type)).slice(-9).reverse(),
    [messages],
  );
  const isGroup = activeChat.type === 'group';
  const isAdmin = (activeChat.admins || []).includes(me?.id);
  const other = activeChat.other;
  const memberIds = new Set(activeChat.members.map((m) => m.id));
  const candidates = contacts.filter((contact) => !memberIds.has(contact.id));

  const togglePicked = (id) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));

  const addSelected = async () => {
    if (!picked.length) return;
    try {
      await addMembers(activeChat.id, picked);
      notify(`${picked.length} deelnemer${picked.length === 1 ? '' : 's'} toegevoegd.`);
    } catch (error) {
      notify(error.message || 'Toevoegen mislukt.', 'error');
    }
    setPicked([]);
    setAdding(false);
  };

  return (
    <aside className="details-pane">
      <div className="details-head">
        <h3 className="serif">Gespreksinfo</h3>
        <button type="button" className="icon-btn" onClick={() => setDetailsOpen(false)} aria-label="Sluiten">
          <X size={18} />
        </button>
      </div>

      <div className="details-scroll">
        <div className="details-hero">
          <Avatar name={activeChat.name} src={activeChat.avatar} size={92} />
          <h2 className="details-name serif">{activeChat.name}</h2>
          {isGroup ? (
            <p className="details-handle">Groep · {activeChat.members.length} deelnemers</p>
          ) : (
            <p className="details-handle">
              @{other?.username} · {lastSeenLabel(lastSeenOf(other?.id) || other?.lastSeen, isOnline(other?.id))}
            </p>
          )}
          {activeChat.about ? <p className="details-about">{activeChat.about}</p> : null}

          <div className="details-actions">
            <button
              type="button"
              className="details-action"
              onClick={() => {
                if (!other) return notify('Bellen kan alleen in één-op-één gesprekken.', 'info');
                startCall(other, 'audio');
              }}
            >
              <Phone size={18} />
              <span>Bellen</span>
            </button>
            <button
              type="button"
              className="details-action"
              onClick={() => {
                if (!other) return notify('Videobellen kan alleen in één-op-één gesprekken.', 'info');
                startCall(other, 'video');
              }}
            >
              <Video size={18} />
              <span>Video</span>
            </button>
            <button
              type="button"
              className="details-action"
              onClick={() => updateChat(activeChat.id, { muted: !activeChat.muted })}
            >
              {activeChat.muted ? <BellOff size={18} /> : <Bell size={18} />}
              <span>{activeChat.muted ? 'Stil' : 'Meldingen'}</span>
            </button>
            <button
              type="button"
              className="details-action"
              onClick={() => updateChat(activeChat.id, { pinned: !activeChat.pinned })}
            >
              <Pin size={18} />
              <span>{activeChat.pinned ? 'Losmaken' : 'Vastpinnen'}</span>
            </button>
          </div>
        </div>

        <div className="details-section">
          <div className="details-section-title">
            <span>Verdwijnende berichten</span>
            <Timer size={15} />
          </div>
          <div className="pill-row">
            {DISAPPEARING.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`chip ${(activeChat.disappearingHours || 0) === option.value ? 'active' : ''}`}
                onClick={() => updateChat(activeChat.id, { disappearingHours: option.value })}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="muted small">
            Nieuwe berichten verdwijnen automatisch na de gekozen periode.
          </p>
        </div>

        <div className="details-section">
          <div className="details-section-title">
            <span>{isGroup ? 'Deelnemers' : 'Contact'}</span>
            <span className="muted small">{activeChat.members.length}</span>
          </div>

          <div className="member-list">
            {activeChat.members.map((member) => {
              const admin = (activeChat.admins || []).includes(member.id);
              return (
                <div className="member-row" key={member.id}>
                  <Avatar
                    name={member.name}
                    src={member.avatar}
                    size={38}
                    showPresence
                    online={isOnline(member.id)}
                  />
                  <div className="member-body">
                    <span className="member-name truncate">
                      {member.name}
                      {member.id === me?.id ? <em className="muted"> (jij)</em> : null}
                    </span>
                    <span className="member-sub truncate">
                      {admin ? 'Beheerder' : `@${member.username}`}
                    </span>
                  </div>
                  {isGroup && isAdmin && member.id !== me?.id ? (
                    <div className="member-tools">
                      <button
                        type="button"
                        className="tool-btn"
                        title={admin ? 'Beheerder verwijderen' : 'Beheerder maken'}
                        onClick={() => setAdmin(activeChat.id, member.id, admin)}
                      >
                        {admin ? <ShieldCheck size={15} /> : <Crown size={15} />}
                      </button>
                      <button
                        type="button"
                        className="tool-btn danger"
                        title="Verwijderen"
                        onClick={() => removeMember(activeChat.id, member.id)}
                      >
                        <UserMinus size={15} />
                      </button>
                    </div>
                  ) : null}
                  {isGroup && !isAdmin && admin ? <Crown size={14} className="gold-icon" /> : null}
                </div>
              );
            })}
          </div>

          {isGroup ? (
            <button type="button" className="btn ghost full sm" onClick={() => setAdding(true)}>
              <UserPlus size={16} /> Deelnemers toevoegen
            </button>
          ) : null}
        </div>

        <div className="details-section">
          <div className="details-section-title">
            <span>Media</span>
            <ImageIcon size={15} />
          </div>
          {media.length === 0 ? (
            <p className="muted small">Nog geen gedeelde media in dit gesprek.</p>
          ) : (
            <div className="media-grid">
              {media.map((message) => (
                <a
                  key={message.id}
                  className="media-cell"
                  href={message.media.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {message.type === 'image' ? (
                    <img src={message.media.url} alt={message.media.name || ''} loading="lazy" />
                  ) : (
                    <video src={message.media.url} preload="metadata" />
                  )}
                </a>
              ))}
            </div>
          )}
        </div>

        <div className="details-section danger-zone">
          {!isGroup && other ? (
            <button
              type="button"
              className="btn ghost full sm danger-text"
              onClick={async () => {
                await blockUser(other.id);
                await refreshChats();
              }}
            >
              <Ban size={16} /> {other.name} blokkeren
            </button>
          ) : null}
          <button
            type="button"
            className="btn ghost full sm danger-text"
            onClick={async () => {
              await removeMember(activeChat.id, me?.id);
              setDetailsOpen(false);
            }}
          >
            {isGroup ? <LogOut size={16} /> : <Trash2 size={16} />}
            {isGroup ? 'Groep verlaten' : 'Gesprek verwijderen'}
          </button>
        </div>
      </div>

      {adding ? (
        <Modal
          title="Deelnemers toevoegen"
          subtitle={`Voeg contacten toe aan ${activeChat.name}`}
          onClose={() => setAdding(false)}
          footer={
            <>
              <button type="button" className="btn ghost" onClick={() => setAdding(false)}>
                Annuleren
              </button>
              <button type="button" className="btn primary" onClick={addSelected} disabled={!picked.length}>
                <Plus size={16} /> Toevoegen ({picked.length})
              </button>
            </>
          }
        >
          {candidates.length === 0 ? (
            <p className="muted">
              Al je contacten zitten al in deze groep. Voeg eerst nieuwe contacten toe via Instellingen.
            </p>
          ) : (
            <div className="member-list">
              {candidates.map((contact) => (
                <button
                  key={contact.id}
                  type="button"
                  className={`member-row selectable ${picked.includes(contact.id) ? 'selected' : ''}`}
                  onClick={() => togglePicked(contact.id)}
                >
                  <Avatar name={contact.name} src={contact.avatar} size={36} online={isOnline(contact.id)} showPresence />
                  <span className="member-body">
                    <span className="member-name">{contact.name}</span>
                    <span className="member-sub">@{contact.username}</span>
                  </span>
                  <span className={`check-dot ${picked.includes(contact.id) ? 'on' : ''}`} />
                </button>
              ))}
            </div>
          )}
        </Modal>
      ) : null}
    </aside>
  );
}
