'use client';
import { useMemo, useRef, useState } from 'react';
import { CalendarDays, ExternalLink, LogOut, Play, Search, Video, X } from 'lucide-react';

/* The unlocked Recorded Classes library: filter by course, search, play in a window. */

export type RecItem = {
  id: string;
  title: string;
  course: string | null;
  courseSlug: string | null;
  date: string;
  description: string;
  kind: 'file' | 'embed' | 'link';
  src: string;
  thumb: string | null;
};

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' });

export default function RecordingsLibrary({ items, intro }: { items: RecItem[]; intro: string }) {
  const [course, setCourse] = useState('all');
  const [q, setQ] = useState('');
  const [playing, setPlaying] = useState<RecItem | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);

  const courses = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((i) => m.set(i.course || 'Other', (m.get(i.course || 'Other') || 0) + 1));
    return [...m.entries()];
  }, [items]);

  const shown = items.filter(
    (i) => (course === 'all' || (i.course || 'Other') === course) && (!q || `${i.title} ${i.course} ${i.description}`.toLowerCase().includes(q.toLowerCase())),
  );

  const open = (i: RecItem) => {
    if (i.kind === 'link') { window.open(i.src, '_blank', 'noopener'); return; }
    setPlaying(i);
    dlg.current?.showModal();
    document.body.style.overflow = 'hidden';
  };
  const close = () => dlg.current?.close();
  const signOut = async () => {
    await fetch('/api/class-videos/login/', { method: 'DELETE' }).catch(() => {});
    window.location.reload();
  };

  return (
    <section className="section rec-lib">
      <div className="container">
        <div className="rec-lib-head">
          <div>
            <div className="eyebrow"><Video size={14} aria-hidden="true" /> Students area</div>
            <h1>Recorded Classes</h1>
            <p>{intro || 'Watch any class again, at your own pace. New recordings are added after each live class.'}</p>
          </div>
          <button type="button" className="btn btn-o btn-sm" onClick={signOut}><LogOut size={16} aria-hidden="true" /> Sign out</button>
        </div>

        {items.length ? (
          <>
            <div className="rec-tools">
              <div className="rec-chips" role="tablist" aria-label="Filter by course">
                <button type="button" role="tab" aria-selected={course === 'all'} className={course === 'all' ? 'on' : ''} onClick={() => setCourse('all')}>All <span>{items.length}</span></button>
                {courses.map(([name, n]) => (
                  <button key={name} type="button" role="tab" aria-selected={course === name} className={course === name ? 'on' : ''} onClick={() => setCourse(name)}>{name} <span>{n}</span></button>
                ))}
              </div>
              <label className="rec-search">
                <Search size={16} aria-hidden="true" />
                <input type="search" placeholder="Search classes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search classes" />
              </label>
            </div>

            <ul className="rec-grid">
              {shown.map((i) => (
                <li key={i.id}>
                  <button type="button" className="rec-card" onClick={() => open(i)}>
                    <span className="rec-thumb">
                      {i.thumb ? <img src={i.thumb} alt="" loading="lazy" /> : <span className="rec-thumb-art" aria-hidden="true"><Video size={34} /></span>}
                      <span className="rec-play" aria-hidden="true">{i.kind === 'link' ? <ExternalLink size={22} /> : <Play size={22} fill="currentColor" />}</span>
                    </span>
                    <span className="rec-meta">
                      {i.course ? <span className="rec-course">{i.course}</span> : null}
                      <strong>{i.title}</strong>
                      <small><CalendarDays size={13} aria-hidden="true" /> {day(i.date)}</small>
                      {i.description ? <span className="rec-desc">{i.description}</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!shown.length ? <p className="rec-none">No classes match your search.</p> : null}
          </>
        ) : (
          <div className="rec-empty">
            <Video size={40} aria-hidden="true" />
            <h2>No recordings yet</h2>
            <p>Recordings appear here after each live class. Please check back soon.</p>
          </div>
        )}
      </div>

      <dialog
        ref={dlg}
        className="rec-dialog"
        aria-label={playing?.title || 'Recorded class'}
        onClose={() => { setPlaying(null); document.body.style.overflow = ''; }}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      >
        {playing ? (
          <div className="rec-dialog-panel">
            <div className="rec-dialog-bar">
              <div>
                {playing.course ? <span className="rec-course">{playing.course}</span> : null}
                <strong>{playing.title}</strong>
              </div>
              <button type="button" className="lc-close" onClick={close} aria-label="Close"><X size={20} /></button>
            </div>
            <div className="rec-player">
              {playing.kind === 'file' ? (
                <video src={playing.src} controls autoPlay playsInline controlsList="nodownload" onContextMenu={(e) => e.preventDefault()} />
              ) : (
                <iframe src={playing.src} title={playing.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
              )}
            </div>
            {playing.description ? <p className="rec-dialog-desc">{playing.description}</p> : null}
          </div>
        ) : null}
      </dialog>
    </section>
  );
}
