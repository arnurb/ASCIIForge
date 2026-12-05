import { sketch } from '../../src';
import { browserHost, EDITOR_COLS, EDITOR_ROWS, makeEditor } from './editor';

sketch({ cols: EDITOR_COLS, rows: EDITOR_ROWS, fontSize: 14 }, makeEditor({ host: browserHost() }), document.getElementById('stage')!);
