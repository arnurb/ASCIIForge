import { applyOps, STORY_END, interpolate, type PageLayout, type Story, StoryError, testCond } from './script';

export interface PanelState {
  art: string;
  caption: string;
  /** Counts up for every panel shown, so a view can animate new ones in. */
  id: number;
}

export interface PageState {
  layout: PageLayout;
  panels: PanelState[];
  id: number;
}

export interface StoryLine {
  kind: 'line';
  speaker?: string;
  mood?: string;
  text: string;
}

export interface ChoiceBeat {
  kind: 'choice';
  /** The line on screen when the menu opened, kept visible above it. */
  prompt?: StoryLine;
  options: { label: string; index: number }[];
}

export type Beat = StoryLine | ChoiceBeat | { kind: 'end' };

interface Snapshot {
  knot: string;
  ip: number;
  vars: Record<string, number>;
  page: PageState;
  beat: Beat;
}

/**
 * Steps through a parsed Story: comic pages and panels, lines of dialogue,
 * menus of choices and variables. Pure logic with no drawing, so a story can
 * be played and checked in tests; StoryView draws it.
 *
 *   const run = new StoryRunner(parseStory(src));
 *   run.beat          // what is on screen now
 *   run.next()        // after a line
 *   run.choose(i)     // at a menu
 *   run.back()        // rewind one beat
 */
export class StoryRunner {
  vars: Record<string, number>;
  page: PageState = { layout: 'row', panels: [], id: 0 };
  beat: Beat = { kind: 'end' };
  /** Cues met since the game last drained them. */
  cues: { name: string; args: string[] }[] = [];
  /** Lines seen so far, oldest first, for a backlog. */
  readonly log: StoryLine[] = [];
  private knot: string;
  private ip = 0;
  private panelIds = 0;
  private readonly order: string[];
  private readonly history: Snapshot[] = [];

  constructor(
    readonly story: Story,
    vars: Record<string, number> = {},
  ) {
    this.vars = { ...vars };
    this.knot = story.start;
    this.order = [...story.knots.keys()];
    this.run();
  }

  get ended(): boolean {
    return this.beat.kind === 'end';
  }

  get canGoBack(): boolean {
    return this.history.length > 0;
  }

  /** Move past the current line. Does nothing at a menu or the end. */
  next(): Beat {
    if (this.beat.kind !== 'line') return this.beat;
    this.save();
    return this.run();
  }

  /** Pick option `index` (as listed in beat.options) at a menu. */
  choose(index: number): Beat {
    const b = this.beat;
    if (b.kind !== 'choice' || !b.options.some((o) => o.index === index)) return this.beat;
    const cmd = this.commands[this.ip - 1];
    if (cmd?.kind !== 'choices') return this.beat;
    const opt = cmd.options[index]!;
    this.save();
    applyOps(opt.ops, this.vars);
    if (opt.target) this.jump(opt.target);
    return this.run();
  }

  /** Rewind to the previous line or menu. Returns false when there is nothing to go back to. */
  back(): boolean {
    const s = this.history.pop();
    if (!s) return false;
    this.knot = s.knot;
    this.ip = s.ip;
    this.vars = s.vars;
    this.page = s.page;
    this.beat = s.beat;
    if (this.log.length > 0 && s.beat.kind === 'line') this.log.pop();
    return true;
  }

  /** Where the story is, as "knot:command", for tests and saves. */
  get position(): string {
    return `${this.knot}:${this.ip}`;
  }

  private get commands() {
    return this.story.knots.get(this.knot) ?? [];
  }

  private save(): void {
    this.history.push({ knot: this.knot, ip: this.ip, vars: { ...this.vars }, page: { ...this.page, panels: [...this.page.panels] }, beat: this.beat });
    if (this.history.length > 500) this.history.shift();
  }

  private jump(target: string): void {
    this.knot = target;
    this.ip = 0;
  }

  /** Run commands until something to show: a line, a menu or the end. */
  private run(): Beat {
    const prompt = this.beat.kind === 'line' ? this.beat : undefined;
    for (let guard = 0; guard < 100000; guard++) {
      if (this.knot === STORY_END) return (this.beat = { kind: 'end' });
      const cmds = this.commands;
      if (this.ip >= cmds.length) {
        // Fall through into the next knot, like a label.
        const k = this.order.indexOf(this.knot);
        this.jump(this.order[k + 1] ?? STORY_END);
        continue;
      }
      const c = cmds[this.ip++]!;
      if (!testCond(c.when, this.vars)) continue;
      switch (c.kind) {
        case 'page':
          this.page = { layout: c.layout, panels: [], id: this.page.id + 1 };
          break;
        case 'panel':
          this.page = { ...this.page, panels: [...this.page.panels, { art: c.art, caption: interpolate(c.caption, this.vars), id: ++this.panelIds }] };
          break;
        case 'cue':
          this.cues.push({ name: c.name, args: c.args });
          break;
        case 'set':
          applyOps(c.ops, this.vars);
          break;
        case 'goto':
          this.jump(c.target);
          break;
        case 'say': {
          const line: StoryLine = { kind: 'line', speaker: c.speaker, mood: c.mood, text: interpolate(c.text, this.vars) };
          this.log.push(line);
          return (this.beat = line);
        }
        case 'choices': {
          const options = c.options.map((o, index) => ({ label: interpolate(o.label, this.vars), index, ok: testCond(o.when, this.vars) })).filter((o) => o.ok);
          if (options.length === 0) continue;
          return (this.beat = { kind: 'choice', prompt, options: options.map(({ label, index }) => ({ label, index })) });
        }
      }
    }
    throw new StoryError(`the story loops forever around ${this.knot}`, 0);
  }
}
