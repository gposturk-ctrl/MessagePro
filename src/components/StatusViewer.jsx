import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Trash2, X } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { useApp } from '../state.jsx';
import { listTime } from '../lib/time.js';

const DURATION = 6000;

export default function StatusViewer({ group, onClose }) {
  const { viewStatus, deleteStatus, notify } = useApp();
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const items = useMemo(() => group.items || [], [group]);
  const item = items[index];
  const isVideo = item?.type === 'video';

  const next = useCallback(() => {
    setIndex((current) => {
      if (current + 1 < items.length) return current + 1;
      onClose();
      return current;
    });
  }, [items.length, onClose]);

  const prev = useCallback(() => {
    setIndex((current) => Math.max(0, current - 1));
  }, []);

  useEffect(() => {
    if (item) viewStatus(item.id);
  }, [item, viewStatus]);

  useEffect(() => {
    if (!item || paused || isVideo) return undefined;
    setProgress(0);
    const started = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - started;
      const value = Math.min(100, (elapsed / DURATION) * 100);
      setProgress(value);
      if (value >= 100) {
        window.clearInterval(timer);
        next();
      }
    }, 60);
    return () => window.clearInterval(timer);
  }, [item, paused, isVideo, next]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') next();
      if (event.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

  if (!item) return null;

  return (
    <div className="status-viewer" role="dialog" aria-modal="true">
      <div className="status-viewer-bg" style={{ background: item.type === 'text' ? item.bg || '#111' : '#05070a' }} />

      <div className="status-bars">
        {items.map((entry, position) => (
          <span key={entry.id} className="status-bar">
            <span
              className="status-bar-fill"
              style={{
                width:
                  position < index ? '100%' : position === index ? `${isVideo ? 0 : progress}%` : '0%',
              }}
            />
          </span>
        ))}
      </div>

      <header className="status-viewer-head">
        <Avatar name={group.user?.name} src={group.user?.avatar} size={40} />
        <div className="status-viewer-meta">
          <strong>{group.user?.name}</strong>
          <span>{listTime(item.createdAt)}</span>
        </div>
        {group.mine ? (
          <button
            type="button"
            className="icon-btn"
            title="Status verwijderen"
            onClick={async () => {
              await deleteStatus(item.id);
              notify('Status verwijderd.');
              onClose();
            }}
          >
            <Trash2 size={17} />
          </button>
        ) : null}
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Sluiten">
          <X size={19} />
        </button>
      </header>

      <div className="status-stage" onClick={() => setPaused((value) => !value)}>
        {item.type === 'text' ? (
          <p className="status-stage-text" style={{ background: item.bg || '#111' }}>
            {item.text}
          </p>
        ) : item.type === 'image' ? (
          <>
            <img src={item.media?.url} alt={item.text || 'Status'} />
            {item.text ? <p className="status-caption">{item.text}</p> : null}
          </>
        ) : (
          <>
            <video
              src={item.media?.url}
              autoPlay
              playsInline
              onEnded={next}
              onTimeUpdate={(event) => {
                const video = event.currentTarget;
                if (video.duration) setProgress((video.currentTime / video.duration) * 100);
              }}
            />
            {item.text ? <p className="status-caption">{item.text}</p> : null}
          </>
        )}
      </div>

      <button type="button" className="status-nav left" onClick={prev} aria-label="Vorige">
        <ChevronLeft size={26} />
      </button>
      <button type="button" className="status-nav right" onClick={next} aria-label="Volgende">
        <ChevronRight size={26} />
      </button>

      <button type="button" className="status-pause" onClick={() => setPaused((value) => !value)}>
        {paused ? <Play size={16} /> : <Pause size={16} />}
        {paused ? 'Doorgaan' : 'Pauze'}
      </button>
    </div>
  );
}
