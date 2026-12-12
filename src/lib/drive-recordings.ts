import { randomBytes } from 'crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { cms } from './cms';
import { RECORDINGS_DIR } from './recordings-store';

/* Sends live class recordings to the owner's Google Drive folder, piece by piece, through
   the Apps Script in deploy/drive. Videos are never stored here, only a small state file
   per upload so a website restart does not interrupt a class. */

const BRIDGE = process.env.DRIVE_BRIDGE_URL || '';
const SECRET = process.env.DRIVE_BRIDGE_SECRET || '';
const STALE_MS = 30 * 60_000;
export const driveReady = () => Boolean(BRIDGE && SECRET);

type State = { id: string; uploadUrl: string; classId: number | string; title: string; course: number | string | null; date: string; received: number; updated: number; fileId?: string; finished?: boolean };

const stateFile = (id: string) => path.join(RECORDINGS_DIR, `drive-${id}.json`);
export const validUploadId = (id: string) => /^[a-f0-9]{24}$/.test(id);

async function readState(id: string): Promise<State | null> {
  try { return JSON.parse(await readFile(stateFile(id), 'utf8')) as State; } catch { return null; }
}
async function writeState(s: State) {
  s.updated = Date.now();
  await mkdir(RECORDINGS_DIR, { recursive: true });
  await writeFile(`${stateFile(s.id)}.tmp`, JSON.stringify(s), { mode: 0o600 });
  await rename(`${stateFile(s.id)}.tmp`, stateFile(s.id));
}

async function bridge(body: Record<string, unknown>) {
  const r = await fetch(BRIDGE, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, secret: SECRET }), signal: AbortSignal.timeout(60_000) });
  const j = (await r.json().catch(() => null)) as ({ ok: boolean; error?: string } & Record<string, unknown>) | null;
  if (!j?.ok) throw new Error(`Google Drive script: ${j?.error || `HTTP ${r.status}`}`);
  return j;
}

export async function startUpload(slug: string, mime: string) {
  const payload = await cms();
  const c = (await payload.find({ collection: 'online-classes', where: { slug: { equals: slug } }, limit: 1, depth: 0, overrideAccess: true })).docs[0];
  if (!c) throw new Error('Class not found');
  const type = mime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
  const now = new Date();
  const stamp = now.toLocaleString('sv-SE', { timeZone: 'Asia/Karachi' }).slice(0, 16).replace(':', '.');
  const res = await bridge({ action: 'start', name: `${c.title} - ${stamp}.${type.slice(6)}`, mime: type });
  const course = c.course && typeof c.course === 'object' ? c.course.id : (c.course ?? null);
  const s: State = { id: randomBytes(12).toString('hex'), uploadUrl: String(res.uploadUrl), classId: c.id, title: String(c.title), course, date: now.toISOString(), received: 0, updated: 0 };
  await writeState(s);
  return s.id;
}

/** Sends one range to Drive. `total` is null until the recording has ended. */
async function put(s: State, range: string, body?: Uint8Array<ArrayBuffer>) {
  const r = await fetch(s.uploadUrl, { method: 'PUT', cache: 'no-store', redirect: 'manual', headers: { 'Content-Range': range }, body: body ?? new Uint8Array(0), signal: AbortSignal.timeout(180_000) });
  if (r.status === 308) {
    const got = r.headers.get('range')?.match(/-(\d+)$/);
    s.received = got ? Number(got[1]) + 1 : 0;
    return;
  }
  if (r.ok) { s.fileId = ((await r.json()) as { id: string }).id; return; }
  throw new Error(`Google Drive HTTP ${r.status}`);
}

export async function sendChunk(id: string, offset: number, total: number | null, chunk: Uint8Array<ArrayBuffer>) {
  const s = await readState(id);
  if (!s) throw new Error('Upload not found');
  if (!s.fileId) {
    if (offset !== s.received) await put(s, 'bytes */*'); // out of step: ask Drive what it has
    if (!s.fileId && offset === s.received) {
      try {
        await put(s, `bytes ${offset}-${offset + chunk.length - 1}/${total ?? '*'}`, chunk);
      } catch (e) {
        // The piece may have arrived even though the answer did not; the retry will ask Drive.
        s.received = -1;
        await writeState(s);
        throw e;
      }
    }
    await writeState(s);
  }
  if (s.fileId) return { done: true, received: total ?? s.received };
  return { done: false, received: s.received };
}

/** Shares the finished file with the player and adds it to Recorded classes, unpublished. */
export async function finishUpload(id: string) {
  const s = await readState(id);
  if (!s || s.finished) return;
  if (!s.fileId) throw new Error('Upload is not complete');
  const { url } = await bridge({ action: 'finish', fileId: s.fileId });
  const payload = await cms();
  const exists = (await payload.find({ collection: 'recordings', where: { videoUrl: { equals: String(url) } }, limit: 1, depth: 0, overrideAccess: true })).docs[0];
  if (!exists) {
    await payload.create({
      collection: 'recordings',
      overrideAccess: true,
      data: { title: s.title, course: s.course as number | null, recordedOn: s.date, source: 'link', videoUrl: String(url), published: false },
    });
  }
  await writeState({ ...s, finished: true }); // kept a while so a repeated last piece is still answered
}

/** If the teacher's browser closed mid-class, keep what reached Drive. */
export async function rescueStale() {
  const files = await readdir(RECORDINGS_DIR).catch(() => [] as string[]);
  for (const f of files) {
    const id = f.match(/^drive-([a-f0-9]{24})\.json$/)?.[1];
    const s = id ? await readState(id) : null;
    if (!s || Date.now() - s.updated < STALE_MS) continue;
    if (s.finished) { await unlink(stateFile(s.id)).catch(() => {}); continue; }
    try {
      if (!s.fileId) {
        await put(s, 'bytes */*');
        if (!s.fileId && s.received === 0) { await unlink(stateFile(s.id)); continue; }
        if (!s.fileId) await put(s, `bytes */${s.received}`);
        await writeState(s);
      }
      await finishUpload(s.id);
    } catch (e) {
      console.error('Recording rescue failed:', (e as Error).message);
      if (Date.now() - new Date(s.date).getTime() > 8 * 86_400_000) await unlink(stateFile(s.id)).catch(() => {}); // Drive forgets uploads after a week
    }
  }
}
