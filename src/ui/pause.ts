import type { CellBuffer } from '../render/cell-buffer';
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
 * The standard pause menu: Resume, Restart, Sound, Main menu, Exit game.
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
      { label: o.titleLabel ?? 'Main menu', action: 'title' },
      { label: 'Exit game', action: 'exit' },
    ];
    this.menu = new Menu({ x: 0, y: 0, w: 26, title: 'Paused', items, theme: o.theme ?? defaultTheme }).centerOn(o.centerX ?? o.cols / 2, o.centerY ?? o.rows / 2);
  }

  private muted = false;

  show(): void {
    this.open = true;
    this.menu.index = 0;
  }

  hide(): void {
    this.open = false;
  }

  /**
   * Run the menu for one step. Returns the action picked (closing the menu
   * for everything but Sound), or undefined. 'resume' also comes back when
   * the pause key is pressed again.
   */
  update(g: PauseHost): PauseAction | string | undefined {
    this.muted = g.sound.muted;
    if (g.pressed(this.closeAction)) {
      this.open = false;
      return 'resume';
    }
    const pick = this.menu.update(g);
    if (pick === undefined) return undefined;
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
    this.menu.draw(buf);
  }
}
