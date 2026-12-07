import { useState } from 'react';
import { EMOJI_GROUPS } from '../lib/ui.js';

export default function EmojiPicker({ onPick, compact = false }) {
  const [group, setGroup] = useState(EMOJI_GROUPS[0].key);
  const active = EMOJI_GROUPS.find((g) => g.key === group) || EMOJI_GROUPS[0];

  return (
    <div className={`emoji-pop glass ${compact ? 'compact' : ''}`} onClick={(event) => event.stopPropagation()}>
      <div className="emoji-tabs">
        {EMOJI_GROUPS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`emoji-tab ${item.key === group ? 'active' : ''}`}
            onClick={() => setGroup(item.key)}
            aria-label={item.key}
          >
            {item.icon}
          </button>
        ))}
      </div>
      <div className="emoji-grid">
        {active.items.map((emoji) => (
          <button key={emoji} type="button" className="emoji-cell" onClick={() => onPick(emoji)}>
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
