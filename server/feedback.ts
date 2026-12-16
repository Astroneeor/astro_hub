/**
 * POST /api/feedback: a feature request, emailed to support through Resend.  Only for signed-in people, five a day
 * each.  What people write is never logged.  Their email address goes along only if they ask for a reply.
 */
import type { Config } from './config.ts';
import { ApiError, readBody, type Session } from './supabase.ts';

const KINDS: Record<string, string> = {
  addon: 'New add-on',
  connection: 'Connect another app',
  change: 'Change something',
  problem: 'Something’s broken',
};
const OFTEN: Record<string, string> = { daily: 'Every day', weekly: 'Every week', sometimes: 'Now and then', '': '' };
const PER_DAY = 5;
const sentToday = new Map<string, number[]>();

const text = (v: unknown, max: number, need = false) => {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string' || v.length > max || (need && !v.trim())) {
    throw new ApiError('bad_request', 'Fill in the title and what it should do.');
  }
  return v.trim();
};
const line = (s: string) => s.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ');
const html = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** The email the token was issued for.  Only read after openSession has proven the token. */
function tokenEmail(req: Request): string {
  try {
    const part = (req.headers.get('authorization') ?? '').split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    const email = JSON.parse(atob(part)).email;
    return typeof email === 'string' && /^[^\s@<>]{1,64}@[^\s@<>]{1,190}$/.test(email) ? email : '';
  } catch {
    return '';
  }
}

export async function sendFeedback(s: Session, req: Request, cfg: Config): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(await readBody(req, 64 * 1024, 'That’s too long.')));
    if (!body || typeof body !== 'object') throw 0;
  } catch (e) {
    throw e instanceof ApiError ? e : new ApiError('bad_request', 'That request didn’t come through right.');
  }
  const kind = String(body.kind ?? '');
  const often = String(body.often ?? '');
  if (!Object.hasOwn(KINDS, kind) || !Object.hasOwn(OFTEN, often)) {
    throw new ApiError('bad_request', 'Pick what kind of request it is.');
  }
  const title = line(text(body.title, 120, true));
  const details = text(body.details, 5000, true);
  const tracks = text(body.tracks, 2000);
  const connects = text(body.connects, 500);
  const c = (body.context && typeof body.context === 'object' ? body.context : {}) as Record<string, unknown>;
  const ctx = {
    version: line(text(c.version, 40)),
    theme: line(text(c.theme, 30)),
    addons: Array.isArray(c.addons)
      ? c.addons.filter((a) => typeof a === 'string').slice(0, 20).map((a) => line(a.slice(0, 40))).join(', ')
      : '',
    device: line(text(c.device, 200)),
    page: line(text(c.page, 40)),
  };
  const email = body.reply === true ? tokenEmail(req) : '';

  if (!cfg.resendKey) throw new ApiError('unavailable', 'Requests aren’t set up yet. Try again later.');
  const now = Date.now();
  const mine = (sentToday.get(s.userId) ?? []).filter((t) => now - t < 86_400_000);
  if (mine.length >= PER_DAY) throw new ApiError('slow_down', 'That’s five requests today. Send more tomorrow.');

  const rows: [string, string][] = [
    ['Kind', KINDS[kind]],
    ['Title', title],
    ['What it should do', details],
    ['What it keeps track of', tracks],
    ['Connects to', connects],
    ['How often', OFTEN[often]],
    ['Reply to', email || 'They didn’t ask for a reply'],
    ['Account', s.userId.slice(0, 8)],
    ['Station version', ctx.version],
    ['Theme', ctx.theme],
    ['Add-ons on', ctx.addons || 'none'],
    ['Device', ctx.device],
    ['Sent from', ctx.page],
  ].filter(([, v]) => v) as [string, string][];
  const plain = rows.map(([k, v]) => `${k}:\n${v}`).join('\n\n');
  const rich = `<table cellpadding="6" style="font-family:sans-serif;border-collapse:collapse">${
    rows.map(([k, v]) =>
      `<tr><td style="vertical-align:top;color:#666;white-space:nowrap">${
        html(k)
      }</td><td style="white-space:pre-wrap">${html(v)}</td></tr>`
    ).join('')
  }</table>`;

  let r: Response;
  try {
    r = await fetch(cfg.resendUrl, {
      method: 'POST',
      headers: { authorization: `Bearer ${cfg.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: cfg.feedbackFrom,
        to: [cfg.feedbackTo],
        subject: `[Station] ${KINDS[kind]}: ${title}`,
        text: plain,
        html: rich,
        ...(email ? { reply_to: email } : {}),
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError('unavailable', 'Your request couldn’t be sent right now. Try again later.');
  }
  await r.body?.cancel();
  if (!r.ok) throw new ApiError('unavailable', 'Your request couldn’t be sent right now. Try again later.');
  mine.push(now);
  sentToday.set(s.userId, mine);
  return new Response(null, { status: 204 });
}
