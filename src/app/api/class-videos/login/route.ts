import { NextResponse } from 'next/server';
import { clean, clientIp } from '@/lib/mail';
import { noteFailedAttempt, tooManyAttempts } from '@/lib/classroom';
import { getRecordingsSettings, makeRecCookie, passwordMatches, REC_COOKIE, REC_COOKIE_DAYS } from '@/lib/recordings-access';

/* Unlocks the Recorded Classes page (POST {password}) or locks it again (DELETE). */

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (tooManyAttempts(ip)) return NextResponse.json({ success: false, data: 'Too many attempts. Please wait 15 minutes.' });

  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty body */ }
  const given = clean(b.password, 100);
  const { password } = await getRecordingsSettings();
  if (!password) return NextResponse.json({ success: false, data: 'Recorded classes are not open yet. Please ask on WhatsApp.' });
  if (!passwordMatches(given, password)) {
    noteFailedAttempt(ip);
    return NextResponse.json({ success: false, data: 'That password is not correct. Please check the message from your teacher.' });
  }

  const res = NextResponse.json({ success: true, data: 'Welcome' });
  res.cookies.set(REC_COOKIE, makeRecCookie(password), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: REC_COOKIE_DAYS * 24 * 60 * 60,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ success: true, data: 'Signed out' });
  res.cookies.set(REC_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
