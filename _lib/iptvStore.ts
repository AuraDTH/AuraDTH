import { createIptvStore, isSafeExternalUrl, type CachedDirectory } from '../../src/server/iptvStoreCore.js';
import { buildChannelDirectory, buildChannelRoutePath, slugify } from '../../src/utils/iptvData.js';

const store = createIptvStore({
  buildChannelDirectory,
  buildChannelRoutePath,
  slugify,
});

export type { CachedDirectory };
export const { hasCachedDirectory, getDirectory, resolveChannelFromDirectory } = store;
export { isSafeExternalUrl };
