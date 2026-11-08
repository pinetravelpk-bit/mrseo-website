'use client';
import { useRef, useState } from 'react';
import { useField } from '@payloadcms/ui';

/* Uploads a class video in 16 MB pieces with a progress bar, then stores the file name. */

const CHUNK = 16 * 1024 * 1024;
const wrap: React.CSSProperties = { border: '1px dashed var(--theme-elevation-250)', borderRadius: 8, padding: 16, marginBottom: 24 };
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n > 1024 ** 3 ? 0 : 1)} MB`;

export function RecordingUploader({ path }: { path: string }) {
  const { value, setValue } = useField<string>({ path });
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const cancel = useRef(false);

  async function upload(file: File) {
    setError('');
    cancel.current = false;
    const total = Math.max(1, Math.ceil(file.size / CHUNK));
    let id = '';
    let offset = 0;
    let index = 0;
    setProgress(0);
    while (index < total) {
      if (cancel.current) { setProgress(null); setStatus('Upload cancelled.'); return; }
      const piece = file.slice(offset, Math.min(offset + CHUNK, file.size));
      let tries = 0;
      for (;;) {
        try {
          const r = await fetch('/api/class-videos/upload/', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/octet-stream',
              'x-file-name': encodeURIComponent(file.name),
              'x-upload-id': id,
              'x-chunk-index': String(index),
              'x-chunk-total': String(total),
              'x-offset': String(offset),
            },
            body: piece,
          });
          const j = (await r.json()) as { success: boolean; data?: string; id?: string; file?: string; received?: number };
          if (r.status === 409 && typeof j.received === 'number' && j.id) {
            // The server is ahead or behind: continue from what it really has.
            id = j.id; offset = j.received; index = Math.floor(offset / CHUNK);
            break;
          }
          if (!j.success) throw new Error(j.data || 'Upload failed');
          id = j.id || id;
          offset += piece.size;
          index += 1;
          setProgress(Math.round((offset / file.size) * 100));
          setStatus(`${mb(offset)} of ${mb(file.size)} uploaded`);
          if (j.file) {
            setValue(j.file);
            setStatus(`Uploaded ${file.name} (${mb(file.size)}). Click Save to publish it.`);
            setProgress(null);
            return;
          }
          break;
        } catch (e) {
          tries += 1;
          if (tries >= 5) {
            setError(`${(e as Error).message}. Please check your internet and choose the file again; the upload restarts.`);
            setProgress(null);
            return;
          }
          setStatus(`Connection problem, retrying (${tries}/4)…`);
          await new Promise((res) => setTimeout(res, 2000 * tries));
        }
      }
    }
  }

  return (
    <div style={wrap}>
      <label style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>Video file</label>
      {value ? (
        <div style={{ marginBottom: 12 }}>
          <video src={`/api/class-videos/video/${value}`} controls preload="metadata" style={{ width: '100%', maxWidth: 560, borderRadius: 8, background: '#000' }} />
          <div style={{ fontSize: 13, opacity: 0.75, marginTop: 6 }}>Saved file: {value}</div>
        </div>
      ) : null}
      {progress === null ? (
        <input
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/x-matroska,.mp4,.webm,.mov,.m4v,.mkv"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }}
        />
      ) : (
        <div>
          <div style={{ height: 10, borderRadius: 5, background: 'var(--theme-elevation-100)', overflow: 'hidden', maxWidth: 560 }}>
            <div style={{ width: `${progress}%`, height: '100%', background: '#3dc43d', transition: 'width .3s' }} />
          </div>
          <div style={{ fontSize: 13, marginTop: 6 }}>{progress}% · {status}</div>
          <button type="button" onClick={() => { cancel.current = true; }} style={{ marginTop: 8 }}>Cancel</button>
        </div>
      )}
      {progress === null && status ? <div style={{ fontSize: 13, marginTop: 8 }}>{status}</div> : null}
      {error ? <div style={{ fontSize: 13, marginTop: 8, color: '#ef5a5a' }}>{error}</div> : null}
      <div style={{ fontSize: 12.5, opacity: 0.7, marginTop: 10 }}>
        {value ? 'Choose another file to replace this video. ' : ''}MP4 works on every phone. Keep this tab open until the upload reaches 100%.
      </div>
    </div>
  );
}
