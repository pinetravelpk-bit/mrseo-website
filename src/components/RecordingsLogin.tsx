'use client';
import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { FormMessage } from './ContactForm';

/* Lock screen for the Recorded Classes page. */
export default function RecordingsLogin({ ready, wa }: { ready: boolean; wa: string }) {
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password') || '');
    if (!password) return setMsg({ ok: false, text: 'Please enter the password.' });
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch('/api/class-videos/login/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const j = (await r.json()) as { success: boolean; data: string };
      if (j.success) { window.location.reload(); return; }
      setMsg({ ok: false, text: j.data });
    } catch {
      setMsg({ ok: false, text: 'Network error. Please check your internet and try again.' });
    }
    setBusy(false);
  }

  return (
    <section className="section rec-lock">
      <div className="container container-narrow">
        <div className="cf-box rec-lock-box">
          <svg className="rec-lock-art" viewBox="0 0 200 140" aria-hidden="true">
            <defs>
              <linearGradient id="rlScreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#173055" /><stop offset="1" stopColor="#0d1a2e" /></linearGradient>
            </defs>
            <circle cx="100" cy="66" r="62" fill="rgba(61,196,61,.08)" />
            <rect x="30" y="22" width="140" height="86" rx="10" fill="url(#rlScreen)" stroke="rgba(160,190,235,.35)" />
            <rect x="42" y="34" width="54" height="34" rx="6" fill="rgba(91,155,255,.35)" />
            <rect x="104" y="34" width="54" height="34" rx="6" fill="rgba(61,196,61,.3)" />
            <rect x="42" y="76" width="116" height="6" rx="3" fill="rgba(160,190,235,.3)" />
            <rect x="42" y="88" width="80" height="6" rx="3" fill="rgba(160,190,235,.2)" />
            <g transform="translate(118 64)">
              <path d="M14 18 v-8 a12 12 0 0 1 24 0 v8" fill="none" stroke="#5ad65a" strokeWidth="5" strokeLinecap="round" />
              <rect x="6" y="17" width="40" height="32" rx="7" fill="#3dc43d" />
              <circle cx="26" cy="31" r="4.5" fill="#06140a" /><rect x="24" y="33" width="4" height="9" rx="2" fill="#06140a" />
            </g>
          </svg>
          <div className="eyebrow"><Lock size={14} aria-hidden="true" /> Students only</div>
          <h1 className="cf-title">Recorded Classes</h1>
          <p className="cf-sub">Watch every recorded class of your course, any time, on your phone or laptop. Enter the password your teacher shared on WhatsApp.</p>

          {ready ? (
            <form onSubmit={onSubmit} noValidate>
              <div className="cf-group">
                <label className="cf-label" htmlFor="rec-pass">Password</label>
                <div className="rec-pass-wrap">
                  <input className="cf-input" id="rec-pass" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required maxLength={100} />
                  <button type="button" className="rec-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
                    {show ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <button type="submit" className="btn btn-g btn-lg btn-block" disabled={busy}>{busy ? 'Checking…' : 'Unlock recordings'}</button>
              <FormMessage msg={msg} id="rec-login-msg" />
            </form>
          ) : (
            <p className="cf-msg success" role="status">Recorded classes will open here soon. Your teacher will share the password on WhatsApp.</p>
          )}
          <p className="cf-note">
            Don’t have the password? <a href={`https://wa.me/${wa}?text=${encodeURIComponent('Hi, I need the password for the Recorded Classes page.')}`} target="_blank" rel="noopener">Ask on WhatsApp</a>
          </p>
        </div>
      </div>
    </section>
  );
}
