const pad = (n) => String(n).padStart(2, '0');

export function clock(ts) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function dayLabel(ts) {
  const today = startOfDay(Date.now());
  const target = startOfDay(ts);
  const diff = Math.round((today - target) / 86400000);
  if (diff === 0) return 'Vandaag';
  if (diff === 1) return 'Gisteren';
  if (diff < 7) return new Date(ts).toLocaleDateString('nl-NL', { weekday: 'long' });
  return new Date(ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: diff > 300 ? 'numeric' : undefined });
}

export function listTime(ts) {
  if (!ts) return '';
  const today = startOfDay(Date.now());
  const target = startOfDay(ts);
  const diff = Math.round((today - target) / 86400000);
  if (diff === 0) return clock(ts);
  if (diff === 1) return 'Gisteren';
  if (diff < 7) return new Date(ts).toLocaleDateString('nl-NL', { weekday: 'short' });
  return new Date(ts).toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit' });
}

export function lastSeenLabel(ts, online) {
  if (online) return 'online';
  if (!ts) return 'laatst gezien: onbekend';
  const diff = Date.now() - ts;
  if (diff < 60000) return 'zojuist online';
  if (diff < 3600000) return `laatst gezien ${Math.round(diff / 60000)} min geleden`;
  if (diff < 86400000) return `laatst gezien ${clock(ts)}`;
  return `laatst gezien ${dayLabel(ts).toLowerCase()} ${clock(ts)}`;
}

export function formatBytes(bytes) {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let index = 0;
  let value = bytes;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(value < 10 && index > 0 ? 1 : 0)} ${units[index]}`;
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}
