import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { cms } from './cms';

/* Students unlock the Recorded Classes page with a shared password. They get a signed
   cookie tied to the current password, so changing the password signs everyone out. */

export const REC_COOKIE = 'mrseo_rec';
export const REC_COOKIE_DAYS = 30;
const SECRET = process.env.PAYLOAD_SECRET || 'local-development-secret-change-me';

const fingerprint = (password: string) => createHash('sha256').update(`rec:${password}`).digest('base64url').slice(0, 16);
const sign = (v: string) => createHmac('sha256', SECRET).update(v).digest('base64url');

export async function getRecordingsSettings(): Promise<{ password: string; intro: string }> {
  const payload = await cms();
  const g = (await payload.findGlobal({ slug: 'recordings-page', overrideAccess: true })) as { password?: string; intro?: string };
  return { password: (g?.password || '').trim(), intro: g?.intro || '' };
}

export function passwordMatches(given: string, password: string) {
  const a = Buffer.from(createHash('sha256').update(given.trim()).digest());
  const b = Buffer.from(createHash('sha256').update(password).digest());
  return Boolean(password) && timingSafeEqual(a, b);
}

export function makeRecCookie(password: string) {
  const v = fingerprint(password);
  return `${v}.${sign(v)}`;
}

export function recCookieValid(cookie: string | undefined, password: string) {
  if (!cookie || !password) return false;
  const [v, s] = cookie.split('.');
  if (!v || !s || v !== fingerprint(password)) return false;
  const expected = sign(v);
  return expected.length === s.length && timingSafeEqual(Buffer.from(expected), Buffer.from(s));
}
