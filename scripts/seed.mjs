/**
 * Demo-data voor lokale verificatie (niet gebruikt in productie).
 * Gebruik: node scripts/seed.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

const salt = () => crypto.randomBytes(16).toString('hex');
const hash = (password, s) => crypto.scryptSync(String(password), s, 64).toString('hex');

const makeUser = (id, username, name, password, about, phone) => {
  const s = salt();
  return {
    id,
    username,
    name,
    phone,
    about,
    avatar: null,
    salt: s,
    hash: hash(password, s),
    createdAt: Date.now() - 86400000 * 4,
    lastSeen: Date.now() - 60000,
    blocked: [],
  };
};

const now = Date.now();

const users = [
  makeUser('u_demo', 'demo', 'Demo Gebruiker', 'demo1234', 'Altijd in voor een goed gesprek.', '+31 6 12345678'),
  makeUser('u_lisa', 'lisa', 'Lisa de Vries', 'lisa1234', 'Ontwerper · Amsterdam', '+31 6 23456789'),
  makeUser('u_mehmet', 'mehmet', 'Mehmet Yılmaz', 'mehmet1234', 'Developer · Rotterdam', '+31 6 34567890'),
];

const msg = (id, chatId, senderId, text, minutesAgo, extra = {}) => ({
  id,
  chatId,
  senderId,
  type: 'text',
  text,
  media: null,
  replyTo: null,
  createdAt: now - minutesAgo * 60000,
  editedAt: null,
  deleted: false,
  deletedFor: [],
  starredBy: [],
  reactions: {},
  readBy: [],
  deliveredTo: [],
  ...extra,
});

const dmChat = {
  id: 'c_demo_lisa',
  type: 'dm',
  name: null,
  avatar: null,
  about: '',
  members: ['u_demo', 'u_lisa'],
  admins: [],
  createdBy: 'u_demo',
  createdAt: now - 86400000 * 3,
  reads: { u_demo: now - 120000, u_lisa: now - 60000 },
  disappearingHours: 0,
};

const groupChat = {
  id: 'c_group_design',
  type: 'group',
  name: 'Studio Team',
  avatar: null,
  about: 'Design & development overleg',
  members: ['u_demo', 'u_lisa', 'u_mehmet'],
  admins: ['u_demo'],
  createdBy: 'u_demo',
  createdAt: now - 86400000 * 2,
  reads: { u_demo: now - 300000 },
  disappearingHours: 0,
};

const messages = [
  msg('m_1', 'c_demo_lisa', 'u_lisa', 'Hoi! Hoe gaat het met het nieuwe ontwerp?', 240),
  msg('m_2', 'c_demo_lisa', 'u_demo', 'Goedemorgen Lisa ☀️ Ik ben er bijna, de laatste details.', 232),
  msg('m_3', 'c_demo_lisa', 'u_lisa', 'Super, ik ben benieuwd naar de typografie.', 228),
  msg('m_4', 'c_demo_lisa', 'u_demo', 'Ik heb gekozen voor een klassieke serif met veel lucht. Voelt luxe.', 220),
  msg('m_5', 'c_demo_lisa', 'u_lisa', 'Prachtig. Stuur je het vanmiddag door?', 90, {
    reactions: { u_demo: '👍' },
    readBy: ['u_demo'],
  }),
  msg('m_6', 'c_group_design', 'u_mehmet', 'De nieuwe build staat klaar om te testen.', 120),
  msg('m_7', 'c_group_design', 'u_lisa', 'Top, ik kijk er vanavond naar.', 110),
];

const contacts = [
  { id: 'ct_1', ownerId: 'u_demo', userId: 'u_lisa', nickname: null, createdAt: now - 86400000 * 3 },
  { id: 'ct_2', ownerId: 'u_demo', userId: 'u_mehmet', nickname: null, createdAt: now - 86400000 * 2 },
  { id: 'ct_3', ownerId: 'u_lisa', userId: 'u_demo', nickname: null, createdAt: now - 86400000 * 3 },
];

const db = {
  users,
  sessions: [],
  chats: [dmChat, groupChat],
  messages,
  contacts,
  statuses: [],
  settings: {},
};

fs.writeFileSync(path.join(DATA_DIR, 'db.json'), JSON.stringify(db, null, 2));
console.log(`Demo-data geschreven naar ${path.join(DATA_DIR, 'db.json')}`);
console.log('Inloggen: demo / demo1234 · lisa / lisa1234 · mehmet / mehmet1234');
