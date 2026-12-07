import { useRef, useState } from 'react';
import {
  Ban,
  Bell,
  Camera,
  Check,
  LogOut,
  MessageSquare,
  Moon,
  Search,
  Sun,
  Trash2,
  UserPlus,
  Volume2,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import { useApp } from '../state.jsx';
import { WALLPAPERS } from '../lib/ui.js';
import { uploadFile } from '../api.js';

function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="setting-row">
      <span className="setting-body">
        <span className="setting-label">{label}</span>
        {hint ? <span className="setting-hint">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`switch ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-knob" />
      </button>
    </label>
  );
}

export default function SettingsPane() {
  const {
    me,
    settings,
    contacts,
    updateProfile,
    updateSettings,
    addContact,
    removeContact,
    blockUser,
    logout,
    notify,
    isOnline,
  } = useApp();

  const [name, setName] = useState(me?.name || '');
  const [about, setAbout] = useState(me?.about || '');
  const [phone, setPhone] = useState(me?.phone || '');
  const [username, setUsername] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarRef = useRef(null);

  const saveProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({ name: name.trim(), about: about.trim(), phone: phone.trim() });
      notify('Profiel bijgewerkt.');
    } catch (error) {
      notify(error.message || 'Opslaan mislukt.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const changeAvatar = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadFile(file);
      await updateProfile({ avatar: uploaded.url });
      notify('Profielfoto bijgewerkt.');
    } catch (error) {
      notify(error.message || 'Uploaden mislukt.', 'error');
    } finally {
      setUploadingAvatar(false);
      if (avatarRef.current) avatarRef.current.value = '';
    }
  };

  return (
    <section className="list-pane settings-pane">
      <div className="list-head">
        <div className="list-head-row">
          <div>
            <p className="eyebrow">Jouw account</p>
            <h2 className="list-title serif">Instellingen</h2>
          </div>
        </div>
      </div>

      <div className="list-scroll">
        <form className="settings-card" onSubmit={saveProfile}>
          <div className="settings-avatar">
            <Avatar name={me?.name} src={me?.avatar} size={84} />
            <button
              type="button"
              className="avatar-edit"
              onClick={() => avatarRef.current?.click()}
              disabled={uploadingAvatar}
              aria-label="Profielfoto wijzigen"
            >
              {uploadingAvatar ? <span className="spin" /> : <Camera size={16} />}
            </button>
            <input ref={avatarRef} type="file" accept="image/*" hidden onChange={changeAvatar} />
          </div>

          <p className="settings-username">
            @{me?.username} <span className="muted small">· je unieke gebruikersnaam</span>
          </p>

          <label className="field">
            <span className="field-label">Naam</span>
            <span className="field-input plain">
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={48} />
            </span>
          </label>
          <label className="field">
            <span className="field-label">Info</span>
            <span className="field-input plain">
              <input value={about} onChange={(event) => setAbout(event.target.value)} maxLength={120} placeholder="Beschikbaar" />
            </span>
          </label>
          <label className="field">
            <span className="field-label">Telefoonnummer</span>
            <span className="field-input plain">
              <input value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={24} placeholder="+31 6 1234 5678" />
            </span>
          </label>

          <button type="submit" className="btn primary full sm" disabled={savingProfile || !name.trim()}>
            {savingProfile ? <span className="spin" /> : <Check size={16} />} Profiel opslaan
          </button>
        </form>

        <div className="settings-card">
          <p className="settings-title">Weergave</p>
          <div className="pill-row">
            <button
              type="button"
              className={`chip ${settings.theme === 'dark' ? 'active' : ''}`}
              onClick={() => updateSettings({ theme: 'dark' })}
            >
              <Moon size={14} /> Donker
            </button>
            <button
              type="button"
              className={`chip ${settings.theme === 'light' ? 'active' : ''}`}
              onClick={() => updateSettings({ theme: 'light' })}
            >
              <Sun size={14} /> Licht
            </button>
          </div>

          <p className="settings-subtitle">Chatachtergrond</p>
          <div className="wallpaper-row">
            {WALLPAPERS.map((wallpaper) => (
              <button
                key={wallpaper.id}
                type="button"
                className={`wallpaper-swatch ${settings.wallpaper === wallpaper.id ? 'active' : ''}`}
                style={{ background: wallpaper.css }}
                onClick={() => updateSettings({ wallpaper: wallpaper.id })}
                title={wallpaper.label}
                aria-label={wallpaper.label}
              />
            ))}
          </div>
        </div>

        <div className="settings-card">
          <p className="settings-title">Privacy & meldingen</p>
          <Toggle
            label="Leesbevestigingen"
            hint="Toon blauwe vinkjes bij gelezen berichten."
            checked={Boolean(settings.readReceipts)}
            onChange={(value) => updateSettings({ readReceipts: value })}
          />
          <Toggle
            label="Laatst gezien"
            hint="Deel wanneer je voor het laatst online was."
            checked={Boolean(settings.showLastSeen)}
            onChange={(value) => updateSettings({ showLastSeen: value })}
          />
          <Toggle
            label="Meldingen"
            hint="Systeemmeldingen bij nieuwe berichten."
            checked={Boolean(settings.notifications)}
            onChange={(value) => {
              if (
                value &&
                typeof window !== 'undefined' &&
                'Notification' in window &&
                window.Notification.permission === 'default'
              ) {
                window.Notification.requestPermission().catch(() => {});
              }
              updateSettings({ notifications: value });
            }}
          />
          <Toggle
            label="Geluid"
            hint="Speel een zachte toon bij ontvangst."
            checked={Boolean(settings.sound)}
            onChange={(value) => updateSettings({ sound: value })}
          />
          <Toggle
            label="Enter verstuurt"
            hint="Uit = Enter maakt een nieuwe regel."
            checked={Boolean(settings.sendOnEnter)}
            onChange={(value) => updateSettings({ sendOnEnter: value })}
          />
        </div>

        <div className="settings-card">
          <p className="settings-title">Contacten ({contacts.length})</p>
          <form
            className="settings-add"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!username.trim()) return;
              try {
                await addContact(username.trim().replace(/^@/, ''));
                setUsername('');
                notify('Contact toegevoegd.');
              } catch (error) {
                notify(error.message || 'Contact toevoegen mislukt.', 'error');
              }
            }}
          >
            <span className="search-field inset">
              <UserPlus size={16} />
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Gebruikersnaam toevoegen"
                aria-label="Gebruikersnaam toevoegen"
              />
            </span>
            <button type="submit" className="btn primary sm" disabled={!username.trim()}>
              Voeg toe
            </button>
          </form>

          {contacts.length === 0 ? (
            <p className="muted small">Nog geen contacten. Voeg iemand toe met een gebruikersnaam.</p>
          ) : (
            <div className="member-list">
              {contacts.map((contact) => (
                <div className="member-row" key={contact.id}>
                  <Avatar name={contact.name} src={contact.avatar} size={36} showPresence online={isOnline(contact.id)} />
                  <span className="member-body">
                    <span className="member-name truncate">{contact.name}</span>
                    <span className="member-sub truncate">@{contact.username}</span>
                  </span>
                  <div className="member-tools">
                    <button
                      type="button"
                      className="tool-btn danger"
                      title="Contact verwijderen"
                      onClick={() => removeContact(contact.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                    <button
                      type="button"
                      className="tool-btn danger"
                      title="Blokkeren"
                      onClick={() => blockUser(contact.id)}
                    >
                      <Ban size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="settings-card">
          <p className="settings-title">Snelkoppelingen</p>
          <div className="settings-links">
            <span className="settings-link"><MessageSquare size={15} /> Berichten, media en reacties</span>
            <span className="settings-link"><Bell size={15} /> Stille gesprekken en pinningen</span>
            <span className="settings-link"><Volume2 size={15} /> Spraakberichten opnemen</span>
            <span className="settings-link"><Search size={15} /> Zoeken in alle gesprekken</span>
          </div>
        </div>

        <button type="button" className="btn ghost full danger-text" onClick={logout}>
          <LogOut size={16} /> Uitloggen
        </button>

        <p className="settings-foot">MessagePro · jouw gesprekken, in stijl.</p>
      </div>
    </section>
  );
}
