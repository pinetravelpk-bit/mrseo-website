import path from 'path';

/* Where uploaded class videos are kept (outside the release folder, next to media). */
export const RECORDINGS_DIR =
  process.env.RECORDINGS_DIR || path.join(path.dirname(process.env.MEDIA_DIR || path.resolve(process.cwd(), 'media')), 'recordings');

export const VIDEO_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
};

/** YouTube or Google Drive link → embeddable player URL and thumbnail, when possible. */
export function videoEmbed(url: string): { embed: string | null; thumb: string | null } {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    let id = '';
    if (host === 'youtu.be') id = u.pathname.slice(1);
    else if (host === 'youtube.com') id = u.searchParams.get('v') || u.pathname.match(/^\/(?:live|embed|shorts)\/([\w-]+)/)?.[1] || '';
    if (/^[\w-]{6,}$/.test(id)) {
      return { embed: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&autoplay=1`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
    }
    const drive = host === 'drive.google.com' && u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1];
    if (drive) return { embed: `https://drive.google.com/file/d/${drive}/preview`, thumb: null };
  } catch { /* not a URL */ }
  return { embed: null, thumb: null };
}
