import { startAnalytics } from '../site/analytics';
import { community } from './registry';
import { communityTiles } from './tiles';

startAnalytics('/community', 'Community games');
communityTiles(document.getElementById('community-list')!, community);
document.getElementById('community-empty')!.hidden = community.length > 0;
