import { randomBytes } from 'crypto';
import { appendFile, mkdir, rename, stat, writeFile } from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';
import { cms } from '@/lib/cms';
import { RECORDINGS_DIR, VIDEO_TYPES } from '@/lib/recordings-store';
import { indexVideo } from '@/lib/video-index';

/* Admin-only chunked video upload. Large recordings are sent in small pieces
   (Cloudflare and nginx limit the size of a single request). Each piece says where it
   starts (x-offset) so a retried piece is never written twice. */

export const dynamic = 'force-dynamic';
const MAX_BYTES = 6 * 1024 ** 3;

const bad = (data: string, status = 400) => NextResponse.json({ success: false, data }, { status });

export async function POST(req: Request) {
  const payload = await cms();
  const { user } = await payload.auth({ headers: req.headers });
  if (!user) return bad('Please log in to the admin again.', 401);

  const name = decodeURIComponent(req.headers.get('x-file-name') || '');
  const ext = path.extname(name).toLowerCase();
  if (!VIDEO_TYPES[ext]) return bad('Please upload an MP4, WebM, MOV, M4V or MKV video.');

  const index = Number(req.headers.get('x-chunk-index'));
  const total = Number(req.headers.get('x-chunk-total'));
  const offset = Number(req.headers.get('x-offset'));
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 0 || total < 1 || index >= total || !Number.isFinite(offset) || offset < 0) {
    return bad('Upload error. Please try again.');
  }

  let id = String(req.headers.get('x-upload-id') || '');
  if (index === 0 && !id) id = `${Date.now().toString(36)}${randomBytes(6).toString('hex')}`;
  if (!/^[a-z0-9]{10,40}$/.test(id)) return bad('Upload error. Please try again.');

  const chunk = Buffer.from(await req.arrayBuffer());
  if (offset + chunk.length > MAX_BYTES) return bad('The video is too large (6 GB maximum).');

  await mkdir(RECORDINGS_DIR, { recursive: true });
  const part = path.join(RECORDINGS_DIR, `${id}.part`);
  const size = await stat(part).then((s) => s.size).catch(() => -1);

  if (index === 0 && offset === 0 && size <= chunk.length) {
    await writeFile(part, chunk);
  } else if (size === offset) {
    await appendFile(part, chunk);
  } else if (size !== offset + chunk.length) {
    // Out of step: tell the uploader how much the server already has.
    return NextResponse.json({ success: false, data: 'Upload out of step', id, received: Math.max(size, 0) }, { status: 409 });
  }

  if (index < total - 1) return NextResponse.json({ success: true, id });

  const file = `${id}${ext}`;
  await rename(part, path.join(RECORDINGS_DIR, file));
  void indexVideo(path.join(RECORDINGS_DIR, file)); // continues after the reply
  return NextResponse.json({ success: true, id, file, done: true });
}
