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
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();

interface Block {
  type: string;
  html?: string;
  text?: string;
  indent?: number;
  checked?: boolean;
  rows?: unknown[][];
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
