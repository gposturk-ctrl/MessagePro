import { useRef, useState } from 'react';
import { Camera, CircleDashed, Plus, Type } from 'lucide-react';
import Avatar from './Avatar.jsx';
import Modal from './Modal.jsx';
import StatusViewer from './StatusViewer.jsx';
import { useApp } from '../state.jsx';
import { listTime } from '../lib/time.js';
import { STATUS_BACKGROUNDS } from '../lib/ui.js';
import { uploadFile } from '../api.js';

export default function StatusPane() {
  const { me, statusFeed, postStatus, notify, isOnline } = useApp();
  const [composerOpen, setComposerOpen] = useState(false);
  const [mode, setMode] = useState('text');
  const [text, setText] = useState('');
  const [bg, setBg] = useState(STATUS_BACKGROUNDS[0]);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null);
  const fileRef = useRef(null);

  const mine = statusFeed.find((group) => group.mine);
  const others = statusFeed.filter((group) => !group.mine);

  const pickFile = (event) => {
    const chosen = event.target.files?.[0];
    if (!chosen) return;
    setFile(chosen);
    setPreview(URL.createObjectURL(chosen));
    setMode(chosen.type.startsWith('video') ? 'video' : 'image');
  };

  const publish = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'text') {
        if (!text.trim()) throw new Error('Schrijf eerst een tekst voor je status.');
        await postStatus({ type: 'text', text: text.trim(), bg });
      } else {
        if (!file) throw new Error('Kies eerst een afbeelding of video.');
        const uploaded = await uploadFile(file);
        await postStatus({
          type: mode === 'video' ? 'video' : 'image',
          text: text.trim(),
          media: uploaded,
          bg,
        });
      }
      setComposerOpen(false);
      setText('');
      setFile(null);
      setPreview(null);
      setMode('text');
      notify('Statusupdate geplaatst. Deze verdwijnt na 24 uur.');
    } catch (error) {
      notify(error.message || 'Status plaatsen mislukt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="list-pane">
      <div className="list-head">
        <div className="list-head-row">
          <div>
            <p className="eyebrow">24 uur zichtbaar</p>
            <h2 className="list-title serif">Statusupdates</h2>
          </div>
          <button
            type="button"
            className="icon-btn solid"
            onClick={() => setComposerOpen(true)}
            aria-label="Status toevoegen"
            title="Status toevoegen"
          >
            <Camera size={19} />
          </button>
        </div>
      </div>

      <div className="list-scroll">
        <button type="button" className="status-card mine" onClick={() => setComposerOpen(true)}>
          <span className="status-card-avatar">
            <Avatar name={me?.name} src={me?.avatar} size={54} />
            <span className="status-add">
              <Plus size={13} />
            </span>
          </span>
          <span className="status-card-body">
            <strong>Mijn status</strong>
            <span>{mine ? `${mine.items.length} update${mine.items.length === 1 ? '' : 's'} · ${listTime(mine.latest)}` : 'Tik om een update te plaatsen'}</span>
          </span>
        </button>

        <p className="section-label">Recente updates</p>

        {others.length === 0 ? (
          <div className="empty-state slim">
            <div className="empty-mark">
              <CircleDashed size={22} />
            </div>
            <p className="empty-title">Nog geen statusupdates</p>
            <p className="empty-text">Zodra je contacten iets delen, verschijnt het hier.</p>
          </div>
        ) : (
          others.map((group) => (
            <button key={group.user.id} type="button" className="status-item" onClick={() => setViewing(group)}>
              <Avatar name={group.user.name} src={group.user.avatar} size={50} ring={!group.allViewed} />
              <span className="status-item-body">
                <span className="status-item-name truncate">{group.user.name}</span>
                <span className="status-item-time">
                  {listTime(group.latest)} · {group.items.length} update{group.items.length === 1 ? '' : 's'}
                  {isOnline(group.user.id) ? ' · online' : ''}
                </span>
              </span>
              {!group.allViewed ? <span className="status-unseen-dot" /> : null}
            </button>
          ))
        )}

        {mine ? (
          <button type="button" className="status-item" onClick={() => setViewing(mine)}>
            <Avatar name={me?.name} src={me?.avatar} size={50} ring />
            <span className="status-item-body">
              <span className="status-item-name truncate">Mijn status</span>
              <span className="status-item-time">{mine.items.length} update{mine.items.length === 1 ? '' : 's'}</span>
            </span>
          </button>
        ) : null}
      </div>

      {composerOpen ? (
        <Modal
          title="Statusupdate plaatsen"
          subtitle="Zichtbaar voor je contacten, 24 uur lang"
          onClose={() => setComposerOpen(false)}
          footer={
            <>
              <button type="button" className="btn ghost" onClick={() => setComposerOpen(false)}>
                Annuleren
              </button>
              <button type="button" className="btn primary" onClick={publish} disabled={busy}>
                {busy ? <span className="spin" /> : 'Plaatsen'}
              </button>
            </>
          }
        >
          <div className="auth-tabs modal-tabs">
            <button
              type="button"
              className={mode === 'text' ? 'active' : ''}
              onClick={() => {
                setMode('text');
                setFile(null);
                setPreview(null);
              }}
            >
              <Type size={14} /> Tekst
            </button>
            <button type="button" className={mode !== 'text' ? 'active' : ''} onClick={() => fileRef.current?.click()}>
              <Camera size={14} /> Foto of video
            </button>
          </div>

          <div className="status-preview" style={{ background: mode === 'text' ? bg : '#000' }}>
            {mode === 'text' ? (
              <span className="status-preview-text">{text || 'Je tekst verschijnt hier'}</span>
            ) : preview ? (
              mode === 'video' ? (
                <video src={preview} muted loop autoPlay playsInline />
              ) : (
                <img src={preview} alt="Voorbeeld" />
              )
            ) : (
              <span className="status-preview-text">Kies een foto of video</span>
            )}
          </div>

          <textarea
            className="status-textarea"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Typ een bijschrift…"
            rows={2}
            maxLength={280}
          />

          {mode === 'text' ? (
            <div className="pill-row">
              {STATUS_BACKGROUNDS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`color-dot ${bg === color ? 'active' : ''}`}
                  style={{ background: color }}
                  onClick={() => setBg(color)}
                  aria-label="Achtergrondkleur"
                />
              ))}
            </div>
          ) : null}

          <input ref={fileRef} type="file" accept="image/*,video/*" hidden onChange={pickFile} />
        </Modal>
      ) : null}

      {viewing ? <StatusViewer group={viewing} onClose={() => setViewing(null)} /> : null}
    </section>
  );
}
