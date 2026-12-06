/**
 * Story scripts: a small text format for visual novels and comic-panel
 * stories, parsed into knots of commands that a StoryRunner steps through.
 *
 *   # comment
 *   == knot                     a named section; the first knot is the start
 *   @page [row|grid|wide]       a new comic page (clears the panels)
 *   @panel art | Caption        add a panel showing `art`, with an optional caption
 *   @cue name args              an event for the game (music, sound, shake...)
 *   NAME: text                  a line of dialogue
 *   NAME (mood): text           ...with the speaker's portrait for that mood
 *   > text                      narration, with no speaker
 *   * Label {ops} -> knot       a choice; consecutive * lines form one menu.
 *                               With no -> the story carries on below the menu
 *   ~ ops                       set variables: `score += 1; met = 1`
 *   -> knot                     jump; `-> END` ends the story
 *   (in a caption, " / " starts a new line)
 *   [cond] any of the above     only if the condition holds: `x`, `!x`, `x >= 3`, `a && b < 2`
 *
 * Text can show variables with {name}. Variables are numbers and start at 0.
 */

export type Op = { name: string; op: '=' | '+=' | '-='; value: number };
export type Cond = { name: string; cmp: '==' | '!=' | '>=' | '<=' | '>' | '<' | 'truthy' | 'falsy'; value: number; and?: Cond };
export type PageLayout = 'row' | 'grid' | 'wide';

export interface ChoiceSpec {
  label: string;
  ops: Op[];
  target?: string;
  when?: Cond;
}

export type Command = (
  | { kind: 'page'; layout: PageLayout }
  | { kind: 'panel'; art: string; caption: string }
  | { kind: 'cue'; name: string; args: string[] }
  | { kind: 'say'; speaker?: string; mood?: string; text: string }
  | { kind: 'choices'; options: ChoiceSpec[] }
  | { kind: 'set'; ops: Op[] }
  | { kind: 'goto'; target: string }
) & { when?: Cond; line: number };

export interface Story {
  start: string;
  knots: Map<string, Command[]>;
  /** Every speaker named in the script. */
  speakers: Set<string>;
  /** Every panel art named in the script. */
  arts: Set<string>;
}

export const STORY_END = 'END';

export class StoryError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`line ${line}: ${message}`);
  }
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseOps(src: string, line = 0): Op[] {
  const out: Op[] = [];
  for (const part of src.split(';').map((s) => s.trim()).filter(Boolean)) {
    const m = /^([A-Za-z_]\w*)\s*(\+=|-=|=)\s*(-?\d+(?:\.\d+)?)$/.exec(part);
    if (!m) throw new StoryError(`can't read "${part}" (try: name += 1)`, line);
    out.push({ name: m[1]!, op: m[2] as Op['op'], value: Number(m[3]) });
  }
  return out;
}

export function parseCond(src: string, line = 0): Cond {
  const both = src.indexOf('&&');
  if (both >= 0) return { ...parseCond(src.slice(0, both), line), and: parseCond(src.slice(both + 2), line) };
  const s = src.trim();
  if (IDENT.test(s)) return { name: s, cmp: 'truthy', value: 0 };
  if (s.startsWith('!') && IDENT.test(s.slice(1).trim())) return { name: s.slice(1).trim(), cmp: 'falsy', value: 0 };
  const m = /^([A-Za-z_]\w*)\s*(==|!=|>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/.exec(s);
  if (!m) throw new StoryError(`can't read condition "${s}"`, line);
  return { name: m[1]!, cmp: m[2] as Cond['cmp'], value: Number(m[3]) };
}

export function testCond(c: Cond | undefined, vars: Record<string, number>): boolean {
  if (!c) return true;
  if (c.and && !testCond(c.and, vars)) return false;
  const v = vars[c.name] ?? 0;
  switch (c.cmp) {
    case 'truthy': return v !== 0;
    case 'falsy': return v === 0;
    case '==': return v === c.value;
    case '!=': return v !== c.value;
    case '>=': return v >= c.value;
    case '<=': return v <= c.value;
    case '>': return v > c.value;
    case '<': return v < c.value;
  }
}

export function applyOps(ops: Op[], vars: Record<string, number>): void {
  for (const o of ops) {
    const v = vars[o.name] ?? 0;
    vars[o.name] = o.op === '=' ? o.value : o.op === '+=' ? v + o.value : v - o.value;
  }
}

/** Replace {name} in text with the variable's value. */
export function interpolate(text: string, vars: Record<string, number>): string {
  return text.replace(/\{([A-Za-z_]\w*)\}/g, (_, n: string) => String(vars[n] ?? 0));
}

export function parseStory(src: string): Story {
  const knots = new Map<string, Command[]>();
  const speakers = new Set<string>();
  const arts = new Set<string>();
  const jumps: { target: string; line: number }[] = [];
  let start = '';
  let cur: Command[] | undefined;
  const lines = src.split(/\r?\n/);

  const need = (n: number) => {
    if (!cur) throw new StoryError('write "== name" to start a knot first', n);
    return cur;
  };

  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    let s = lines[i]!.trim();
    if (!s || s.startsWith('#')) continue;
    const knot = /^==\s*([A-Za-z_]\w*)\s*$/.exec(s);
    if (knot) {
      const name = knot[1]!;
      if (knots.has(name)) throw new StoryError(`knot "${name}" is defined twice`, n);
      cur = [];
      knots.set(name, cur);
      if (!start) start = name;
      continue;
    }
    let when: Cond | undefined;
    const guard = /^\[([^\]]+)\]\s*(.*)$/.exec(s);
    if (guard && !s.startsWith('* ')) {
      when = parseCond(guard[1]!, n);
      s = guard[2]!;
    }
    const list = need(n);

    if (s.startsWith('*')) {
      let rest = s.slice(1).trim();
      let cwhen: Cond | undefined;
      const g = /^\[([^\]]+)\]\s*(.*)$/.exec(rest);
      if (g) {
        cwhen = parseCond(g[1]!, n);
        rest = g[2]!;
      }
      let target: string | undefined;
      const arrow = rest.lastIndexOf('->');
      if (arrow >= 0) {
        target = rest.slice(arrow + 2).trim();
        rest = rest.slice(0, arrow).trim();
        jumps.push({ target, line: n });
      }
      let ops: Op[] = [];
      const o = /\{([^}]*=[^}]*)\}\s*$/.exec(rest);
      if (o) {
        ops = parseOps(o[1]!, n);
        rest = rest.slice(0, o.index).trim();
      }
      if (!rest) throw new StoryError('a choice needs a label', n);
      const opt: ChoiceSpec = { label: rest, ops, target, when: cwhen };
      const last = list[list.length - 1];
      if (last?.kind === 'choices' && last.line === n - 1 - countBlankBefore(lines, i)) {
        last.options.push(opt);
        last.line = n;
      } else list.push({ kind: 'choices', options: [opt], when, line: n });
      continue;
    }
    if (s.startsWith('->')) {
      const target = s.slice(2).trim();
      jumps.push({ target, line: n });
      list.push({ kind: 'goto', target, when, line: n });
      continue;
    }
    if (s.startsWith('~')) {
      list.push({ kind: 'set', ops: parseOps(s.slice(1), n), when, line: n });
      continue;
    }
    if (s.startsWith('>')) {
      list.push({ kind: 'say', text: s.slice(1).trim(), when, line: n });
      continue;
    }
    if (s.startsWith('@')) {
      const [word = '', ...args] = s.slice(1).split(/\s+/);
      if (word === 'page') {
        const layout = (args[0] ?? 'row') as PageLayout;
        if (!['row', 'grid', 'wide'].includes(layout)) throw new StoryError(`unknown page layout "${layout}"`, n);
        list.push({ kind: 'page', layout, when, line: n });
      } else if (word === 'panel') {
        const body = s.slice(1 + word.length).trim();
        const bar = body.indexOf('|');
        const art = (bar < 0 ? body : body.slice(0, bar)).trim();
        if (!art) throw new StoryError('@panel needs an art name', n);
        arts.add(art);
        list.push({ kind: 'panel', art, caption: bar < 0 ? '' : body.slice(bar + 1).trim(), when, line: n });
      } else if (word === 'cue') {
        if (!args[0]) throw new StoryError('@cue needs a name', n);
        list.push({ kind: 'cue', name: args[0], args: args.slice(1), when, line: n });
      } else throw new StoryError(`unknown directive @${word}`, n);
      continue;
    }
    const say = /^([A-Z][A-Z0-9_]*)\s*(?:\(([\w-]+)\))?\s*:\s*(.*)$/.exec(s);
    if (say) {
      speakers.add(say[1]!);
      list.push({ kind: 'say', speaker: say[1], mood: say[2], text: say[3]!, when, line: n });
      continue;
    }
    throw new StoryError(`can't read "${s}"`, n);
  }
  if (!start) throw new StoryError('the story has no knots', 1);
  for (const j of jumps) if (j.target !== STORY_END && !knots.has(j.target)) throw new StoryError(`no knot named "${j.target}"`, j.line);
  return { start, knots, speakers, arts };
}

/** Comment lines between two choice lines don't split the menu. */
function countBlankBefore(lines: string[], i: number): number {
  let k = 0;
  while (i - 1 - k >= 0 && lines[i - 1 - k]!.trim().startsWith('#')) k++;
  return k;
}
