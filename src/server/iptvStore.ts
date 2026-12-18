import { createIptvStore, isSafeExternalUrl, type CachedDirectory } from './iptvStoreCore.ts';
import { buildChannelDirectory, buildChannelRoutePath, slugify } from '../utils/iptvData.ts';

const store = createIptvStore({
  buildChannelDirectory,
  buildChannelRoutePath,
  slugify,
});

export type { CachedDirectory };
export const { hasCachedDirectory, getDirectory, resolveChannelFromDirectory } = store;
export { isSafeExternalUrl };
