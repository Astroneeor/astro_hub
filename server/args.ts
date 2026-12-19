/** What a tool or address accepts: described once, shown to assistants as a schema, and checked here. */
import { clean } from './clean.ts';
import { ApiError } from './supabase.ts';

export interface Arg {
  description: string;
  type?: 'string' | 'integer' | 'array';
  enum?: string[];
  /** For a list: what each item takes. */
  items?: Args;
  required?: string[];
}
export type Args = Record<string, Arg>;
export type Given = Record<string, string>;
const MAX_ITEMS = 50;

export function schemaOf(args: Args, required?: string[]): object {
  const one = ({ items, required: need, ...a }: Arg) =>
    items ? { ...a, maxItems: MAX_ITEMS, items: schemaOf(items, need) } : { type: 'string', ...a };
  return {
    type: 'object',
    properties: Object.fromEntries(Object.entries(args).map(([k, a]) => [k, one(a)])),
    ...(required ? { required } : {}),
    additionalProperties: false,
  };
}

/**
 * Checks what was sent.  Models leave options out by sending null or "", and send numbers as text or the other way
 * round, so those are fine.  Lists come back under `lists`.
 */
export function readArgs(
  name: string,
  args: Args,
  required: string[] | undefined,
  given: unknown,
): { values: Given; lists: Record<string, Given[]> } {
  const bad = (message: string) => new ApiError('bad_request', message);
  if (given !== undefined && given !== null && (typeof given !== 'object' || Array.isArray(given))) {
    throw bad(`${name} takes an object.`);
  }
  const values: Given = {};
  const lists: Record<string, Given[]> = {};
  for (const [k, v] of Object.entries(given ?? {})) {
    if (!Object.hasOwn(args, k)) {
      const names = Object.keys(args);
      throw bad(names.length ? `${name} only takes: ${names.join(', ')}.` : `${name} takes no arguments.`);
    }
    if (v === null || v === '') continue;
    const { items, required: need } = args[k];
    if (items) {
      let list = v;
      if (typeof v === 'string') {
        try {
          list = JSON.parse(v); // small models sometimes write the list out as text
        } catch { /* refused below */ }
      }
      if (!Array.isArray(list)) throw bad(`${k} must be a list.`);
      if (list.length > MAX_ITEMS) throw bad(`${k} can have up to ${MAX_ITEMS} at a time.`);
      lists[k] = list.map((x, i) =>
        readArgs(`${k} number ${i + 1}`, items, need, typeof x === 'string' ? { title: x } : x).values
      );
      continue;
    }
    if (typeof v !== 'string' && typeof v !== 'number') throw bad(`${k} must be text.`);
    values[k] = clean(String(v));
  }
  for (const k of required ?? []) if (!values[k] && !lists[k]?.length) throw bad(`${name} needs ${k}.`);
  return { values, lists };
}
