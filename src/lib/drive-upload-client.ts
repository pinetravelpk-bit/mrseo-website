/* Browser side: sends a recording to Google Drive while it is still being made.
   Anything not confirmed by Drive stays queued and is retried until it arrives. */

const UNIT = 256 * 1024; // Drive accepts multiples of this, except for the last piece
const MIN = 8 * UNIT;
const MAX = 32 * UNIT;
const API = '/api/class-videos/drive/';

export type UploadState = { status: 'uploading' | 'retrying' | 'done'; sent: number; total: number; error?: string };
type Reply = { success: boolean; data?: string; id?: string; received?: number; done?: boolean };

export class DriveUpload {
  private queue = new Blob([]);
  private sent = 0;
  private id = '';
  private ended = false;
  private running = false;
  private finished = false;

  constructor(private slug: string, private mime: string, private onState: (s: UploadState) => void, private retryMs = 3000) {}

  push(b: Blob) { this.queue = new Blob([this.queue, b]); void this.run(); }
  end() { this.ended = true; void this.run(); }

  private report(status: UploadState['status'], error?: string) { this.onState({ status, sent: this.sent, total: this.sent + this.queue.size, error }); }

  private async call(init: RequestInit): Promise<Reply> {
    const r = await fetch(API, { credentials: 'include', ...init });
    const j = (await r.json().catch(() => null)) as Reply | null;
    if (!j?.success) throw new Error(j?.data || `Error ${r.status}`);
    return j;
  }

  private async run() {
    if (this.running || this.finished) return;
    this.running = true;
    let wait = this.retryMs;
    // A piece is always kept back until the end, because the last one closes the file.
    while (!this.finished && (this.ended ? this.queue.size > 0 : this.queue.size > MIN)) {
      try {
        if (!this.id) this.id = (await this.call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: this.slug, mime: this.mime }) })).id!;
        const last = this.ended && this.queue.size <= MAX;
        const size = last ? this.queue.size : Math.min(MAX, Math.floor((this.queue.size - 1) / UNIT) * UNIT);
        const headers: Record<string, string> = { 'Content-Type': 'application/octet-stream', 'x-upload-id': this.id, 'x-offset': String(this.sent) };
        if (last) headers['x-total'] = String(this.sent + size);
        const j = await this.call({ method: 'PUT', headers, body: this.queue.slice(0, size) });
        if (j.done) { this.sent += this.queue.size; this.queue = new Blob([]); this.finished = true; this.report('done'); break; }
        const moved = (j.received ?? 0) - this.sent;
        if (moved <= 0 || moved > this.queue.size) throw new Error('Google Drive did not take the last piece');
        this.queue = this.queue.slice(moved);
        this.sent += moved;
        wait = this.retryMs;
        this.report('uploading');
      } catch (e) {
        this.report('retrying', (e as Error).message);
        await new Promise((r) => setTimeout(r, wait));
        wait = Math.min(wait * 2, 30_000);
      }
    }
    this.running = false;
  }
}
