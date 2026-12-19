/**
 * Removes characters nobody can see.  They can hide instructions for an AI model inside text that looks harmless, or
 * make text read differently from what it is.  Used on everything an assistant sends and everything it is given.
 *
 * Joiners and direction marks are needed in some languages and emoji, so one at a time is fine; a run of them is not.
 */
export function clean(s: string): string {
  return s
    .toWellFormed() // first, so that removing something can't join two halves into a new hidden character
    .replace(
      // deno-lint-ignore no-control-regex
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u2028-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF0-\uFFFB\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/gu,
      '',
    )
    .replace(
      /([\u061C\u200C-\u200F\uFE00-\uFE0F])[\u061C\u200C-\u200F\uFE00-\uFE0F]+/gu,
      (run) => run.includes('\uFE0F\u200D') ? '\uFE0F\u200D' : run[0],
    );
}

/** An answer as JSON, with every piece of text cleaned. */
export const cleanJson = (x: unknown): string => JSON.stringify(x, (_, v) => typeof v === 'string' ? clean(v) : v);
