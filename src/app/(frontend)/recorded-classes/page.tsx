import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import RecordingsLibrary, { type RecItem } from '@/components/RecordingsLibrary';
import RecordingsLogin from '@/components/RecordingsLogin';
import { cms, getSite } from '@/lib/cms';
import { getRecordingsSettings, recCookieValid, REC_COOKIE } from '@/lib/recordings-access';
import { videoEmbed } from '@/lib/recordings-store';

/* Password-protected library of recorded classes for enrolled students. */

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Recorded Classes | MrSEO.pk',
  description: 'Recorded online classes for MrSEO.pk students.',
  robots: { index: false, follow: false },
};

type Rel = { name?: string; slug?: string } | number | null | undefined;
const courseOf = (c: Rel) => (c && typeof c === 'object' ? { name: c.name ?? null, slug: c.slug ?? null } : { name: null, slug: null });

export default async function RecordedClassesPage() {
  const [{ password, intro }, { settings }] = await Promise.all([getRecordingsSettings(), getSite()]);
  const unlocked = recCookieValid((await cookies()).get(REC_COOKIE)?.value, password);

  if (!unlocked) {
    return (
      <main id="main-content">
        <RecordingsLogin ready={Boolean(password)} wa={settings.whatsapp} />
      </main>
    );
  }

  const payload = await cms();
  const [uploads, classes] = await Promise.all([
    payload.find({ collection: 'recordings', where: { published: { equals: true } }, sort: '-recordedOn', limit: 300, depth: 1, overrideAccess: true }),
    payload.find({
      collection: 'online-classes',
      where: { and: [{ recordingUrl: { exists: true } }, { recordingUrl: { not_equals: '' } }] },
      sort: '-startsAt',
      limit: 200,
      depth: 1,
      overrideAccess: true,
    }),
  ]);

  const items: RecItem[] = [];
  const seen = new Set<string>();
  for (const r of uploads.docs) {
    const course = courseOf(r.course as Rel);
    const base = { id: `r${r.id}`, title: r.title as string, course: course.name, courseSlug: course.slug, date: (r.recordedOn as string) || (r.createdAt as string), description: (r.description as string) || '' };
    if (r.source !== 'link' && r.videoFile) {
      items.push({ ...base, kind: 'file', src: `/api/class-videos/video/${r.videoFile}`, thumb: null });
    } else if (r.source === 'link' && r.videoUrl) {
      const url = String(r.videoUrl);
      const { embed, thumb } = videoEmbed(url);
      seen.add(url);
      items.push({ ...base, kind: embed ? 'embed' : 'link', src: embed || url, thumb });
    }
  }
  for (const c of classes.docs) {
    const url = String(c.recordingUrl || '').trim();
    if (!url || seen.has(url) || /^test\b/i.test(String(c.title))) continue;
    const course = courseOf(c.course as Rel);
    const { embed, thumb } = videoEmbed(url);
    items.push({ id: `c${c.id}`, title: c.title as string, course: course.name, courseSlug: course.slug, date: c.startsAt as string, description: (c.notes as string) || '', kind: embed ? 'embed' : 'link', src: embed || url, thumb });
  }
  items.sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <main id="main-content">
      <RecordingsLibrary items={items} intro={intro} />
    </main>
  );
}
