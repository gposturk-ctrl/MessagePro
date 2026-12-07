import { avatarStyle, initials } from '../lib/ui.js';

export default function Avatar({
  name = '',
  src = null,
  size = 44,
  online = false,
  showPresence = false,
  ring = false,
  className = '',
}) {
  return (
    <span className={`avatar-wrap ${className}`} style={{ width: size, height: size }}>
      {ring && <span className="status-ring" aria-hidden="true" />}
      <span
        className="avatar"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.36), ...avatarStyle(name, src) }}
      >
        {src ? <img src={src} alt="" /> : initials(name)}
      </span>
      {showPresence && <span className={`presence-dot ${online ? 'on' : ''}`} aria-hidden="true" />}
    </span>
  );
}
