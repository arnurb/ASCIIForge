import type { CellBuffer } from '../render/cell-buffer';
import { type Credits, CreditsPanel } from './credits';
import { type Theme, defaultTheme, dimBuffer } from './draw';
import { Menu, type MenuItem, type UIInput } from './widgets';

export type PauseAction = 'resume' | 'restart' | 'title' | 'exit';

export interface PauseMenuOptions {
  /** Screen size, to centre the menu. */
  cols: number;
  rows: number;
  theme?: Theme;
  /** Offer "Restart". Default true. */
  restart?: boolean;
  /** Label for going back to the game's own title screen. Default 'Main menu'. */
  titleLabel?: string;
  /** Extra items, shown after Resume. Their actions are returned as they are. */
  extra?: MenuItem<string>[];
  /**
   * Who made the game. When given (and not empty), the menu gets a Credits
   * item that opens a credits panel; Esc or Enter goes back to the menu.
   * Games pass g.credits, which the page fills in from its game list.
   */
  credits?: Credits;
  /** Shown under the credits list. Default 'Made with Natyalipi'. */
  creditsFooter?: string;
  /** Where the menu's centre goes, if not the middle of the screen. */
  centerX?: number;
  centerY?: number;
}

/** Anything that can mute and leave: a Sketch. */
interface PauseHost extends UIInput {
  sound: { muted: boolean };
  exit(): void;
  pressed(action: string): boolean;
}

/**
 * The standard pause menu: Resume, Restart, Sound, Credits, Main menu, Exit game.
 * The game opens it on its pause key and, while it is open, calls update()
 * instead of its own simulation. Sound is handled here and Exit game calls
 * g.exit(), which leaves for the page the game was opened from; the game
 * handles the rest (restart, title) from the returned action.
 *
 *   if (pause.open) { const a = pause.update(g); if (a === 'title') ...; return; }
 *   if (g.pressed('pause')) pause.show();
 */
export class PauseMenu {
  open = false;
  readonly menu: Menu<string>;
  /** Keys that close the menu again (resume). Default the 'pause' action. */
  closeAction = 'pause';

  constructor(o: PauseMenuOptions) {
    const items: MenuItem<string>[] = [
      { label: 'Resume', action: 'resume', hint: 'Esc' },
      ...(o.extra ?? []),
      ...(o.restart === false ? [] : [{ label: 'Restart', action: 'restart' }]),
      { label: 'Sound', action: 'mute', hint: () => (this.muted ? 'off' : 'on') },
      ...(o.credits?.length ? [{ label: 'Credits', action: 'credits' }] : []),
      { label: o.titleLabel ?? 'Main menu', action: 'title' },
      { label: 'Exit game', action: 'exit' },
    ];
    this.menu = new Menu({ x: 0, y: 0, w: 26, title: 'Paused', items, theme: o.theme ?? defaultTheme }).centerOn(o.centerX ?? o.cols / 2, o.centerY ?? o.rows / 2);
    this.cx = o.centerX ?? o.cols / 2;
    this.cy = o.centerY ?? o.rows / 2;
    if (o.credits?.length) this.creditsPanel = new CreditsPanel(o.credits, { theme: o.theme, footer: o.creditsFooter ?? 'Made with Natyalipi' });
  }

  /** The credits panel, if the game has credits. */
  readonly creditsPanel: CreditsPanel | undefined;
  /** The credits panel is showing over the menu. */
  showingCredits = false;
  /** Steps since the credits opened, for the stage's curtains. */
  private creditsSteps = 0;
  private readonly cx: number;
  private readonly cy: number;

  private muted = false;

  show(): void {
    this.open = true;
    this.showingCredits = false;
    this.menu.index = 0;
  }

  hide(): void {
    this.open = false;
    this.showingCredits = false;
  }

  /**
   * Run the menu for one step. Returns the action picked (closing the menu
   * for everything but Sound), or undefined. 'resume' also comes back when
   * the pause key is pressed again.
   */
  update(g: PauseHost): PauseAction | string | undefined {
    this.muted = g.sound.muted;
    if (this.showingCredits) {
      this.creditsSteps++;
      const p = g.pointer;
      if (g.pressed(this.closeAction) || g.input.pressed('Enter') || g.input.pressed('Space') || g.input.pressed('fire') || (p.pressed && p.inside)) this.showingCredits = false;
      return undefined;
    }
    if (g.pressed(this.closeAction)) {
      this.open = false;
      return 'resume';
    }
    const pick = this.menu.update(g);
    if (pick === undefined) return undefined;
    if (pick === 'credits') {
      this.showingCredits = true;
      this.creditsSteps = 0;
      return undefined;
    }
    if (pick === 'mute') {
      g.sound.muted = !g.sound.muted;
      this.muted = g.sound.muted;
      return pick;
    }
    this.open = false;
    if (pick === 'exit') g.exit();
    return pick;
  }

  /** Dim the frozen game and draw the menu over it. */
  draw(buf: CellBuffer, dim = 0.35): void {
    if (!this.open) return;
    dimBuffer(buf, dim);
    if (this.showingCredits && this.creditsPanel) this.creditsPanel.draw(buf, this.cx, this.cy, this.creditsSteps / 60);
    else this.menu.draw(buf);
  }
}
