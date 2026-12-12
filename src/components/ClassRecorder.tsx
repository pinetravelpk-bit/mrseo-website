'use client';
import { DriveUpload, type UploadState } from '@/lib/drive-upload-client';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';

/* One-click class recording for the teacher. Records the screen plus the teacher's
   microphone plus the students' voices, and downloads the video when stopped.
   Students' voices come from the computer sound if Chrome shares it; otherwise one
   extra click captures this tab's sound (works on every computer, Mac included).
   If Google Drive is connected, the recording is also sent there during the class and
   added to Recorded classes (unpublished). A copy is always saved to this computer. */

export type RecorderHandle = { stop: () => Promise<void>; recording: () => boolean };

type Phase = 'idle' | 'starting' | 'recording' | 'saving';

const pickType = () => {
  const types = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) || '';
};
const clock = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
};
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

const ClassRecorder = forwardRef<RecorderHandle, { title: string; slug: string; ended: boolean }>(function ClassRecorder({ title, slug, ended }, ref) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState('');
  const [supported, setSupported] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streams = useRef<MediaStream[]>([]);
  const audio = useRef<AudioContext | null>(null);
  const done = useRef<(() => void) | null>(null);
  const mixRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const [needVoices, setNeedVoices] = useState(false);
  const [driveOn, setDriveOn] = useState(false);
  const [upload, setUpload] = useState<UploadState | null>(null);
  const drive = useRef<DriveUpload | null>(null);
  const uploading = Boolean(upload && upload.status !== 'done');

  useEffect(() => {
    setSupported(Boolean(navigator.mediaDevices?.getDisplayMedia) && typeof MediaRecorder !== 'undefined');
    fetch('/api/class-videos/drive/', { credentials: 'include' }).then((r) => r.json()).then((j) => setDriveOn(Boolean(j.ready))).catch(() => {});
  }, []);

  useEffect(() => {
    if (phase !== 'recording') return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Closing the tab now would lose the recording or the rest of the upload.
  useEffect(() => {
    if (phase !== 'recording' && !uploading) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase, uploading]);

  const cleanup = () => {
    streams.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streams.current = [];
    audio.current?.close().catch(() => {});
    audio.current = null;
    mixRef.current = null;
    setNeedVoices(false);
  };

  const save = useCallback((type: string) => {
    const blob = new Blob(chunks.current, { type: type || 'video/webm' });
    chunks.current = [];
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
    const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `MrSEO class - ${safeName(title)} - ${date}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }, [title]);

  const start = async () => {
    setError('');
    setPhase('starting');
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 },
        audio: true,
        // Chrome: offer "share system audio" so students' voices are recorded too.
        systemAudio: 'include',
        selfBrowserSurface: 'include',
        surfaceSwitching: 'include',
      } as DisplayMediaStreamOptions);
      streams.current.push(screen);
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null);
      if (mic) streams.current.push(mic);

      // Mix computer sound and microphone into one audio track.
      const ctx = new AudioContext();
      audio.current = ctx;
      const mix = ctx.createMediaStreamDestination();
      mixRef.current = mix;
      [screen, mic].forEach((s) => { if (s && s.getAudioTracks().length) ctx.createMediaStreamSource(s).connect(mix); });

      const type = pickType();
      const out = new MediaStream([...screen.getVideoTracks(), ...mix.stream.getAudioTracks()]);
      const r = new MediaRecorder(out, { mimeType: type || undefined, videoBitsPerSecond: 900_000, audioBitsPerSecond: 96_000 });
      chunks.current = [];
      const up = driveOn ? new DriveUpload(slug, r.mimeType || type, setUpload) : null;
      drive.current = up;
      if (up) setUpload({ status: 'uploading', sent: 0, total: 0 });
      r.ondataavailable = (e) => { if (e.data.size) { chunks.current.push(e.data); up?.push(e.data); } };
      r.onstop = () => {
        setPhase('saving');
        up?.end();
        save(r.mimeType || type);
        cleanup();
        setPhase('idle');
        setSecs(0);
        done.current?.();
        done.current = null;
      };
      // Stopping the share from Chrome's own bar also ends the recording.
      screen.getVideoTracks()[0]?.addEventListener('ended', () => { if (r.state !== 'inactive') r.stop(); });
      r.start(10_000);
      rec.current = r;
      setSecs(0);
      setPhase('recording');
      // No computer sound shared: ask for this tab's sound so students' questions are recorded.
      if (!screen.getAudioTracks().length) setNeedVoices(true);
    } catch {
      cleanup();
      setPhase('idle');
      setError('Recording did not start. Click Record again and choose what to share.');
    }
  };

  // Adds the classroom tab's sound (students' voices) to a running recording.
  const addVoices = async () => {
    const ctx = audio.current, mix = mixRef.current;
    if (!ctx || !mix) return;
    setError('');
    try {
      const tab = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { suppressLocalAudioPlayback: false },
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        systemAudio: 'exclude',
      } as DisplayMediaStreamOptions);
      const tracks = tab.getAudioTracks();
      tab.getVideoTracks().forEach((t) => t.stop()); // only the sound is needed
      if (!tracks.length) {
        setError('No sound was shared. Click “Add students’ voices” again and keep “Also share tab audio” switched on.');
        return;
      }
      streams.current.push(new MediaStream(tracks));
      ctx.createMediaStreamSource(new MediaStream(tracks)).connect(mix);
      setNeedVoices(false);
    } catch {
      setError('Students’ voices were not added. Click “Add students’ voices” and choose Share.');
    }
  };

  const stop = useCallback(
    () =>
      new Promise<void>((resolve) => {
        const r = rec.current;
        if (!r || r.state === 'inactive') return resolve();
        done.current = resolve;
        r.stop();
        rec.current = null;
      }),
    [],
  );

  useImperativeHandle(ref, () => ({ stop, recording: () => rec.current?.state === 'recording' }), [stop]);

  useEffect(() => () => { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); }, []);

  // The class was closed from its own toolbar: finish the recording.
  useEffect(() => { if (ended) void stop(); }, [ended, stop]);

  if (!supported) return null;

  const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
  const driveText = !upload
    ? ''
    : upload.status === 'done'
      ? '✓ Saved to Google Drive. Publish it in admin → Recorded classes.'
      : upload.status === 'retrying'
        ? `Google Drive: trying again (${mb(upload.sent)} sent)`
        : phase === 'recording'
          ? `Google Drive: ${mb(upload.sent)} sent`
          : `Sending to Google Drive: ${mb(upload.sent)} of ${mb(upload.total)}. Keep this tab open.`;

  return (
    <div className="rec-ctl">
      {driveText ? <span className={`rec-drive is-${upload!.status}`} role="status" title={upload!.error}>{driveText}</span> : null}
      {phase === 'recording' ? (
        <button type="button" className="rec-btn is-on" onClick={() => stop()} title="Stop and download the recording">
          <span className="rec-dot" aria-hidden="true" /> REC {clock(secs)} <span className="rec-stop">Stop</span>
        </button>
      ) : ended ? null : (
        <button type="button" className="rec-btn" onClick={start} disabled={phase !== 'idle' || uploading} title="Record this class to your computer">
          <span className="rec-dot" aria-hidden="true" /> {phase === 'starting' ? 'Choose what to record…' : phase === 'saving' ? 'Saving…' : 'Record'}
        </button>
      )}
      {phase === 'recording' && needVoices ? (
        <div className="rec-voices" role="alert">
          <span>Students’ voices are not being recorded yet.</span>
          <button type="button" className="rec-voices-btn" onClick={addVoices}>🔊 Add students’ voices</button>
          <small>Click it, then click <b>Share</b> (keep “Also share tab audio” on).</small>
          {error ? <small className="rec-voices-err">{error}</small> : null}
        </div>
      ) : null}
      {error && !(phase === 'recording' && needVoices) ? <span className="rec-err" role="status">{error}</span> : null}
    </div>
  );
});

export default ClassRecorder;
