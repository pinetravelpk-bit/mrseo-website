import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';
import { cookies } from 'next/headers';
import { cms } from '@/lib/cms';
import { RECORDINGS_DIR, VIDEO_TYPES } from '@/lib/recordings-store';
import { getRecordingsSettings, recCookieValid, REC_COOKIE } from '@/lib/recordings-access';

/* Streams an uploaded class video (with seeking) to students who unlocked the
   Recorded Classes page, or to logged-in admins. */

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ file: string }> };

export async function GET(req: Request, { params }: Props) {
  const { file } = await params;
  const ext = path.extname(file).toLowerCase();
  if (!/^[a-z0-9]{10,40}\.[a-z0-9]{3,4}$/.test(file) || !VIDEO_TYPES[ext]) return new Response('Not found', { status: 404 });

  const { password } = await getRecordingsSettings();
  let allowed = recCookieValid((await cookies()).get(REC_COOKIE)?.value, password);
  if (!allowed) {
    const payload = await cms();
    allowed = Boolean((await payload.auth({ headers: req.headers })).user);
  }
  if (!allowed) return new Response('Please unlock the Recorded Classes page first.', { status: 403 });

  const full = path.join(RECORDINGS_DIR, file);
  const info = await stat(full).catch(() => null);
  if (!info) return new Response('Not found', { status: 404 });
  const size = info.size;

  const headers: Record<string, string> = {
    'Content-Type': VIDEO_TYPES[ext],
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
  };

  const range = req.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    let start = range[1] ? Number(range[1]) : NaN;
    let end = range[2] ? Number(range[2]) : size - 1;
    if (Number.isNaN(start)) { start = Math.max(size - end, 0); end = size - 1; } // suffix range: last N bytes
    end = Math.min(end, size - 1, start + 8 * 1024 * 1024 - 1); // serve at most 8 MB per request
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
    }
    const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }

  const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
  return new Response(stream, { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
}
