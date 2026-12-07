import { useState } from 'react';
import { ArrowRight, Lock, Phone, Sparkles, User, Users, Video, Zap } from 'lucide-react';
import { useApp } from '../state.jsx';

const FEATURES = [
  { icon: Zap, title: 'Realtime berichten', text: 'Bezorging, gelezen-status en typen-indicators in milliseconden.' },
  { icon: Users, title: 'Groepen & beheerders', text: 'Deelnemers beheren, rollen toekennen en samen plannen.' },
  { icon: Sparkles, title: 'Statusupdates', text: 'Deel momenten die na 24 uur automatisch verdwijnen.' },
  { icon: Video, title: 'Bellen & videobellen', text: 'Directe verbinding via WebRTC, zonder plugins.' },
];

export default function AuthScreen() {
  const { login, register } = useApp();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', username: '', password: '', phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const username = form.username.trim().toLowerCase();
    if (username.length < 3) {
      setError('Kies een gebruikersnaam van minimaal 3 tekens.');
      return;
    }
    if (form.password.length < 6) {
      setError('Je wachtwoord moet minimaal 6 tekens bevatten.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(username, form.password);
      } else {
        await register({
          username,
          name: form.name.trim() || username,
          password: form.password,
          phone: form.phone.trim(),
        });
      }
    } catch (err) {
      setError(err.message || 'Er ging iets mis. Probeer het opnieuw.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-art">
        <div className="auth-art-inner">
          <div className="auth-brand">
            <span className="auth-mark">M</span>
            <div>
              <div className="brand-name serif">MessagePro</div>
              <div className="brand-tag">Private messaging, perfected</div>
            </div>
          </div>

          <h1 className="auth-headline serif">
            Conversaties met
            <br />
            <em>karakter</em> en klasse.
          </h1>
          <p className="auth-sub">
            Eén verfijnde plek voor je berichten, groepen, statusupdates en oproepen. Snel, privé en
            volledig in het Nederlands.
          </p>

          <div className="auth-features">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div className="auth-feature" key={title}>
                <span className="auth-feature-icon">
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <span>{text}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="auth-foot">
            <span className="dot-live" /> End-to-end versleutelde sessies · MessagePro
          </div>
        </div>
      </div>

      <div className="auth-form-wrap">
        <div className="auth-card glass">
          <div className="auth-tabs">
            <button
              type="button"
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Inloggen
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'active' : ''}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Account aanmaken
            </button>
          </div>

          <h2 className="auth-title serif">
            {mode === 'login' ? 'Welkom terug' : 'Begin met MessagePro'}
          </h2>
          <p className="auth-desc">
            {mode === 'login'
              ? 'Meld je aan om verder te gaan waar je gebleven was.'
              : 'Maak in enkele seconden een account en nodig daarna je contacten uit.'}
          </p>

          <form onSubmit={submit} className="col" noValidate>
            {mode === 'register' && (
              <label className="field">
                <span className="field-label">Naam</span>
                <span className="field-input">
                  <User size={16} />
                  <input
                    value={form.name}
                    onChange={update('name')}
                    placeholder="Bijv. Sophie de Vries"
                    autoComplete="name"
                    maxLength={40}
                  />
                </span>
              </label>
            )}

            <label className="field">
              <span className="field-label">Gebruikersnaam</span>
              <span className="field-input">
                <User size={16} />
                <input
                  value={form.username}
                  onChange={update('username')}
                  placeholder="sophie"
                  autoComplete="username"
                  autoCapitalize="none"
                  maxLength={24}
                  required
                />
              </span>
            </label>

            {mode === 'register' && (
              <label className="field">
                <span className="field-label">Telefoonnummer (optioneel)</span>
                <span className="field-input">
                  <Phone size={16} />
                  <input
                    value={form.phone}
                    onChange={update('phone')}
                    placeholder="+31 6 12345678"
                    autoComplete="tel"
                    maxLength={24}
                  />
                </span>
              </label>
            )}

            <label className="field">
              <span className="field-label">Wachtwoord</span>
              <span className="field-input">
                <Lock size={16} />
                <input
                  type="password"
                  value={form.password}
                  onChange={update('password')}
                  placeholder="Minimaal 6 tekens"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                />
              </span>
            </label>

            {error ? <div className="form-error">{error}</div> : null}

            <button type="submit" className="btn primary auth-submit" disabled={busy}>
              {busy ? (
                <span className="spin" />
              ) : (
                <>
                  {mode === 'login' ? 'Inloggen' : 'Account aanmaken'}
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          <p className="auth-legal">
            Door verder te gaan ga je akkoord met de huisregels van MessagePro. Je gesprekken blijven
            van jou.
          </p>
        </div>
      </div>
    </div>
  );
}
