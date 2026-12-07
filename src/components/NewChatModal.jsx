import { useEffect, useMemo, useState } from 'react';
import { Search, UserPlus, Users } from 'lucide-react';
import Avatar from './Avatar.jsx';
import Modal from './Modal.jsx';
import { api } from '../api.js';
import { useApp } from '../state.jsx';

export default function NewChatModal({ onClose }) {
  const { contacts, startDm, createGroup, addContact, notify, isOnline, me } = useApp();
  const [tab, setTab] = useState('direct');
  const [term, setTerm] = useState('');
  const [people, setPeople] = useState([]);
  const [groupName, setGroupName] = useState('');
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const query = term.trim();
    if (query.length < 1) {
      setPeople([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api(`/api/users/search?q=${encodeURIComponent(query)}`);
        setPeople(data.users || []);
      } catch {
        setPeople([]);
      } finally {
        setSearching(false);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [term]);

  const known = useMemo(() => {
    const map = new Map();
    for (const contact of contacts) map.set(contact.id, contact);
    for (const person of people) map.set(person.id, person);
    return [...map.values()].filter((person) => person.id !== me?.id);
  }, [contacts, people, me?.id]);

  const toggle = (id) => setPicked((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));

  const openDm = async (userId) => {
    setBusy(true);
    try {
      await startDm(userId);
      onClose();
    } catch (error) {
      notify(error.message || 'Gesprek starten mislukt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitGroup = async () => {
    if (!groupName.trim() || picked.length < 1) return;
    setBusy(true);
    try {
      await createGroup(groupName.trim(), picked);
      onClose();
    } catch (error) {
      notify(error.message || 'Groep aanmaken mislukt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Nieuw gesprek"
      subtitle="Start een privégesprek of richt een groep op"
      onClose={onClose}
      width={520}
      footer={
        tab === 'group' ? (
          <>
            <button type="button" className="btn ghost" onClick={onClose}>
              Annuleren
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={submitGroup}
              disabled={busy || !groupName.trim() || picked.length === 0}
            >
              <Users size={16} /> Groep aanmaken ({picked.length})
            </button>
          </>
        ) : null
      }
    >
      <div className="auth-tabs modal-tabs">
        <button type="button" className={tab === 'direct' ? 'active' : ''} onClick={() => setTab('direct')}>
          Direct
        </button>
        <button type="button" className={tab === 'group' ? 'active' : ''} onClick={() => setTab('group')}>
          Groep
        </button>
      </div>

      {tab === 'group' ? (
        <label className="field">
          <span className="field-label">Groepsnaam</span>
          <span className="field-input plain">
            <input
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Bijv. Project Atlas"
              maxLength={40}
              autoFocus
            />
          </span>
        </label>
      ) : null}

      <div className="search-field inset">
        <Search size={16} />
        <input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Zoek op naam, gebruikersnaam of telefoonnummer"
          autoFocus={tab === 'direct'}
          aria-label="Gebruikers zoeken"
        />
      </div>

      {term.trim() && !searching && people.length === 0 ? (
        <button
          type="button"
          className="btn ghost full sm"
          onClick={async () => {
            try {
              await addContact(term.trim().toLowerCase());
              setTerm('');
            } catch (error) {
              notify(error.message || 'Contact toevoegen mislukt.', 'error');
            }
          }}
        >
          <UserPlus size={16} /> “{term.trim()}” toevoegen als contact
        </button>
      ) : null}

      <div className="member-list modal-list">
        {known.length === 0 ? (
          <p className="muted small">
            Nog geen contacten. Zoek iemand op gebruikersnaam om te beginnen — deel je eigen naam @{me?.username}.
          </p>
        ) : (
          known.map((person) => {
            const active = picked.includes(person.id);
            return (
              <button
                key={person.id}
                type="button"
                className={`member-row selectable ${active ? 'selected' : ''}`}
                disabled={busy}
                onClick={() => (tab === 'group' ? toggle(person.id) : openDm(person.id))}
              >
                <Avatar
                  name={person.name}
                  src={person.avatar}
                  size={38}
                  showPresence
                  online={isOnline(person.id)}
                />
                <span className="member-body">
                  <span className="member-name truncate">{person.name}</span>
                  <span className="member-sub truncate">@{person.username}</span>
                </span>
                {tab === 'group' ? (
                  <span className={`check-dot ${active ? 'on' : ''}`} />
                ) : (
                  <span className="row-hint">Chat</span>
                )}
              </button>
            );
          })
        )}
      </div>
    </Modal>
  );
}
