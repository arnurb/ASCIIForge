import { community } from '../community/registry';
import { communityTiles } from '../community/tiles';

// Community games on the landing page: static previews only. Their code only
// ever runs in the sandboxed player, never on this page.
communityTiles(document.getElementById('community-list')!, community, true);
