import { CircleDashed, LogOut, MessageSquare, Settings, Star } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { useApp } from '../state.jsx';

export default function Rail() {
  const { me, view, setView, chats, statusFeed, logout, setDetailsOpen } = useApp();

  const unread = chats.reduce((total, chat) => total + (chat.unread || 0), 0);
  const unseenStatuses = statusFeed.filter((group) => !group.mine && !group.allViewed).length;

  const go = (target) => {
    setView(target);
    setDetailsOpen(false);
  };

  return (
    <aside className="rail">
      <div className="rail-brand" title="MessagePro">
        <span className="auth-mark small">M</span>
      </div>

      <nav className="rail-nav">
        <button
          type="button"
          className={`rail-btn ${view === 'chats' ? 'active' : ''}`}
          onClick={() => go('chats')}
          aria-label="Berichten"
          title="Berichten"
        >
          <MessageSquare size={20} />
          {unread > 0 && <span className="rail-badge">{unread > 99 ? '99+' : unread}</span>}
        </button>

        <button
          type="button"
          className={`rail-btn ${view === 'status' ? 'active' : ''}`}
          onClick={() => go('status')}
          aria-label="Statusupdates"
          title="Statusupdates"
        >
          <CircleDashed size={20} />
          {unseenStatuses > 0 && <span className="rail-dot" />}
        </button>

        <button
          type="button"
          className={`rail-btn ${view === 'starred' ? 'active' : ''}`}
          onClick={() => go('starred')}
          aria-label="Sterren"
          title="Sterren"
        >
          <Star size={20} />
        </button>

        <button
          type="button"
          className={`rail-btn ${view === 'settings' ? 'active' : ''}`}
          onClick={() => go('settings')}
          aria-label="Instellingen"
          title="Instellingen"
        >
          <Settings size={20} />
        </button>
      </nav>

      <div className="rail-spacer" />

      <button
        type="button"
        className="rail-avatar"
        onClick={() => go('settings')}
        title={`${me?.name} · @${me?.username}`}
      >
        <Avatar name={me?.name} src={me?.avatar} size={38} showPresence online />
      </button>

      <button type="button" className="rail-btn subtle" onClick={logout} aria-label="Uitloggen" title="Uitloggen">
        <LogOut size={18} />
      </button>
    </aside>
  );
}
