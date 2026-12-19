/** A note's blocks (js/blocks.js) as Markdown. */
import type { Rec } from './library.ts';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
const MARKS: Record<string, string> = {
  b: '**',
  strong: '**',
  i: '*',
  em: '*',
  s: '~~',
  strike: '~~',
  del: '~~',
  code: '`',
};

/** Text with bold, italics, code and links; every other tag is dropped. */
function inline(html: unknown): string {
  const links: string[] = [];
  return String(html ?? '').split(/(<\/?[a-z](?:"[^"]*"|'[^']*'|[^'">])*>)/i).map((part) => {
    const tag = /^<(\/?)([a-z][a-z0-9]*)/i.exec(part);
    if (!tag) return decode(part);
    const name = tag[2].toLowerCase();
    if (name === 'br') return '\n';
    if (name === 'a') {
      if (tag[1]) {
        const url = links.pop();
        return url ? `](${url})` : '';
      }
      const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(part);
      const url = decode(href?.[1] ?? href?.[2] ?? '');
      links.push(/^(https?:|mailto:)/i.test(url) ? url : '');
      return links.at(-1) ? '[' : '';
    }
    return MARKS[name] ?? '';
  }).join('');
}
const oneLine = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean).join(' ');

interface Block {
  type: string;
  html?: string;
  text?: string;
  indent?: number;
  checked?: boolean;
  rows?: unknown[][];
  head?: boolean;
  url?: string;
  title?: string;
  caption?: string;
}

function table(rows: unknown): string {
  const cells = (Array.isArray(rows) ? rows : []).filter(Array.isArray)
    .map((r) => r.map((c: unknown) => oneLine(inline(c)).replaceAll('|', '\\|')));
  const width = Math.max(0, ...cells.map((r) => r.length));
  if (!width) return '';
  const lines = cells.map((r) => `| ${[...r, ...Array(width - r.length).fill('')].join(' | ')} |`);
  lines.splice(1, 0, `|${' --- |'.repeat(width)}`);
  return lines.join('\n');
}

export function blocksToMarkdown(blocks: Block[]): string {
  const out: string[] = [];
  const count: number[] = [];
  for (const b of blocks) {
    const level = Math.max(0, Math.min(6, Number(b.indent) || 0));
    if (b.type === 'ol') {
      count.length = level + 1;
      count[level] = (count[level] ?? 0) + 1;
    } else count.length = Math.min(count.length, level);
    const pad = '  '.repeat(level);
    const body = inline(b.html);
    switch (b.type) {
      case 'h1':
      case 'h2':
      case 'h3':
        out.push(`${'#'.repeat(+b.type[1])} ${oneLine(body)}`);
        break;
      case 'todo':
        out.push(`${pad}- [${b.checked ? 'x' : ' '}] ${oneLine(body)}`);
        break;
      case 'ul':
      case 'toggle':
        out.push(`${pad}- ${oneLine(body)}`);
        break;
      case 'ol':
        out.push(`${pad}${count[level]}. ${oneLine(body)}`);
        break;
      case 'quote':
      case 'callout':
        out.push(body.split('\n').map((l) => `> ${l}`).join('\n'));
        break;
      case 'code': {
        const code = String(b.text ?? '');
        const fence = '`'.repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map((m) => m[0].length + 1)));
        out.push(`${fence}\n${code}\n${fence}`);
        break;
      }
      case 'divider':
        out.push('---');
        break;
      case 'table':
        out.push(table(b.rows));
        break;
      case 'image':
        out.push(`[image${b.caption ? ': ' + oneLine(String(b.caption)) : ''}]`);
        break;
      case 'link':
        if (b.url) out.push(b.title ? `[${oneLine(String(b.title))}](${b.url})` : String(b.url));
        break;
      case 'toc':
        break;
      default:
        out.push(body);
    }
  }
  return out.join('\n').trim();
}

/** What is written in a record: its blocks, or the plain text older ones have. */
export function toMarkdown(rec: Rec): string {
  if (Array.isArray(rec.doc?.blocks)) return blocksToMarkdown(rec.doc.blocks.filter((b: unknown) => b));
  return String((rec.col === 'notes' ? rec.content : rec.notes) ?? '').trim();
}

/* ---------- the other way: what an assistant writes, as blocks ---------- */

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Whether a link's text names one website while the link goes to another. */
function misleading(label: string, url: string): boolean {
  const named = /^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})(?:[/:?#]|$)/i.exec(label.replace(/[*_~`]/g, '').trim())?.[1];
  const real = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1].toLowerCase();
  if (!real) return false;
  const bare = (h: string) => h.toLowerCase().replace(/^www\./, '').replace(/:\d+$/, '');
  return real.includes('@') || (!!named && bare(named) !== bare(real));
}

/**
 * One line as the HTML the app keeps in a block.  The app puts this on the page as it is, so everything is escaped
 * first and only the few tags added below can be in it.  Lengths are limited so no text can make this slow.
 */
function inlineHtml(text: string): string {
  const aside: string[] = []; // code and links, set aside so nothing inside them is changed
  const later = (html: string) => `\u0000${aside.push(html) - 1}\u0000`;
  return escape(text.replaceAll('\u0000', ''))
    .replace(/`([^`]{1,2000})`/g, (_, code) => later(`<code>${code}</code>`))
    .replace(
      /\[([^\[\]]{1,500})\]\((https?:\/\/[^\s()]{1,2000}|mailto:[^\s()]{1,300})\)/gi,
      (_, label, url) =>
        misleading(label, url) ? `${label} (${url})` : later(`<a href="${url}">`) + label + later('</a>'),
    )
    .replace(/\*\*(\S(?:.{0,1000}?\S)?)\*\*/g, '<b>$1</b>')
    .replace(/~~(\S(?:.{0,1000}?\S)?)~~/g, '<s>$1</s>')
    .replace(/(^|[\s(>])([*_])(?=[^\s*_])(.{0,1000}?[^\s*_])\2(?=$|[\s).,:;!?<])/g, '$1<i>$3</i>')
    // deno-lint-ignore no-control-regex
    .replace(/\u0000(\d+)\u0000/g, (_, i) => aside[Number(i)]);
}

/** The same reading of Markdown as `fromText` in js/blocks.js, plus bold, italics, code and links.  `plain`: without. */
export function markdownToBlocks(text: string, plain = false): Block[] {
  const html = plain ? escape : inlineHtml;
  const out: Block[] = [];
  const add = (b: Block) =>
    void out.push({ id: 'b' + crypto.randomUUID().slice(0, 8), indent: 0, ...b } as Block & { id: string });
  let code: string[] | null = null;
  let rows: string[][] | null = null;
  const endTable = (head = false) => {
    if (rows) add({ type: 'table', rows, head });
    rows = null;
  };
  let head = false;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const s = raw.trim();
    if (code) {
      if (s.startsWith('```')) {
        add({ type: 'code', text: code.join('\n') });
        code = null;
      } else code.push(raw);
      continue;
    }
    if (/^\|.*\|$/.test(s)) {
      if (rows && /^[\s:|-]+$/.test(s) && s.includes('---')) head = true;
      else (rows ??= []).push(s.slice(1, -1).split('|').map((c) => html(c.trim())));
      continue;
    }
    endTable(head);
    head = false;
    if (s.startsWith('```')) {
      code = [];
      continue;
    }
    const indent = Math.min(6, Math.floor(/^\s*/.exec(raw)![0].replaceAll('\t', '  ').length / 2));
    let m: RegExpExecArray | null;
    if (!s) {
      const last = out.at(-1);
      if (last && !(last.type === 'p' && !last.html)) add({ type: 'p', html: '' });
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(s))) add({ type: `h${Math.min(3, m[1].length)}`, html: html(m[2]) });
    else if ((m = /^(?:[-*+]\s+)?\[( |x|X)\]\s*(.*)$/.exec(s))) {
      add({ type: 'todo', html: html(m[2]), checked: m[1] !== ' ', indent });
    } else if ((m = /^[-*•+]\s+(.*)$/.exec(s))) add({ type: 'ul', html: html(m[1]), indent });
    else if ((m = /^\d+[.)]\s+(.*)$/.exec(s))) add({ type: 'ol', html: html(m[1]), indent });
    else if ((m = /^>\s?(.*)$/.exec(s))) add({ type: 'quote', html: html(m[1]) });
    else if (/^(-{3,}|\*{3,}|_{3,})$/.test(s)) add({ type: 'divider' });
    else add({ type: 'p', html: html(s), indent });
  }
  endTable(head);
  if (code) add({ type: 'code', text: (code as string[]).join('\n') });
  while (out.length && out.at(-1)!.type === 'p' && !out.at(-1)!.html) out.pop();
  return out;
}
