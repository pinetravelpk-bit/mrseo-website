import { NextResponse } from 'next/server';
import { cms } from '@/lib/cms';
import { driveReady, finishUpload, rescueStale, sendChunk, startUpload, validUploadId } from '@/lib/drive-recordings';

/* Teacher-only: streams a running class recording to Google Drive.
   GET: is Drive connected? POST: start. PUT: one piece (the last one publishes the entry). */

export const dynamic = 'force-dynamic';
const MAX_CHUNK = 16 * 1024 * 1024;

const isAdmin = async (req: Request) => Boolean((await (await cms()).auth({ headers: req.headers })).user);
const bad = (data: string, status = 400) => NextResponse.json({ success: false, data }, { status });
const failed = (e: unknown) => {
  console.error('Drive recording:', (e as Error).message);
  return bad((e as Error).message, 502);
};

export async function GET(req: Request) {
  if (!(await isAdmin(req))) return bad('Please log in to the admin again.', 401);
  if (driveReady()) rescueStale().catch((e) => console.error('Recording rescue failed:', e));
  return NextResponse.json({ success: true, ready: driveReady() });
}

export async function POST(req: Request) {
  if (!(await isAdmin(req))) return bad('Please log in to the admin again.', 401);
  if (!driveReady()) return bad('Google Drive is not connected.', 503);
  const b = (await req.json().catch(() => ({}))) as { slug?: string; mime?: string };
  try {
    return NextResponse.json({ success: true, id: await startUpload(String(b.slug || '').slice(0, 40), String(b.mime || '')) });
  } catch (e) { return failed(e); }
}

export async function PUT(req: Request) {
  if (!(await isAdmin(req))) return bad('Please log in to the admin again.', 401);
  const id = req.headers.get('x-upload-id') || '';
  const offset = Number(req.headers.get('x-offset'));
  const rawTotal = req.headers.get('x-total');
  const total = rawTotal ? Number(rawTotal) : null;
  const chunk = new Uint8Array(await req.arrayBuffer());
  const end = offset + chunk.length;
  if (!validUploadId(id) || !Number.isSafeInteger(offset) || offset < 0 || !chunk.length || chunk.length > MAX_CHUNK || (total !== null && total !== end) || (total === null && chunk.length % 262_144)) {
    return bad('Upload error.');
  }
  try {
    const r = await sendChunk(id, offset, total, chunk);
    if (r.done) await finishUpload(id);
    return NextResponse.json({ success: true, ...r });
  } catch (e) { return failed(e); }
}
