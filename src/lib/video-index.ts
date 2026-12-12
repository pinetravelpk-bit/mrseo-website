import { execFile } from 'child_process';
import { rename, stat, unlink } from 'fs/promises';
import path from 'path';

/* Browser recordings have no index, so players must read the whole file before they
   start. This rewrites the file with the index at the front (same picture and sound).
   Needs ffmpeg on the server; without it the video is left as it is. */
export async function indexVideo(file: string) {
  const ext = path.extname(file).toLowerCase();
  const flags = ext === '.webm' ? ['-cues_to_front', '1'] : ['.mp4', '.m4v', '.mov'].includes(ext) ? ['-movflags', '+faststart'] : null;
  if (!flags) return;
  const tmp = `${file.slice(0, -ext.length)}.index${ext}.part`;
  const format = { '.webm': 'webm', '.mov': 'mov' }[ext] || 'mp4';
  try {
    await new Promise<void>((resolve, reject) => {
      execFile('ffmpeg', ['-v', 'error', '-y', '-i', file, '-map', '0:v', '-map', '0:a?', '-c', 'copy', ...flags, '-f', format, tmp], { timeout: 15 * 60_000 }, (e) => (e ? reject(e) : resolve()));
    });
    const [before, after] = await Promise.all([stat(file), stat(tmp)]); // throws if the video was deleted meanwhile
    if (after.size < before.size * 0.9) throw new Error('indexed file is too small');
    await rename(tmp, file);
  } catch (e) {
    console.error('Video index:', (e as Error).message);
    await unlink(tmp).catch(() => {});
  }
}
