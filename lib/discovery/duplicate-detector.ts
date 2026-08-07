import 'server-only';

import type { RawDiscoveredItem } from '@/lib/discovery/types';

/** Fingerprint of the significant words in a title, used to catch the same story republished across sources. */
function titleFingerprint(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((word) => word.length > 3)
    .sort()
    .join('-');
}

/** Removes exact URL duplicates, then near-duplicate titles (same story, different source/URL). */
export class DuplicateDetector {
  dedupe(items: RawDiscoveredItem[]): RawDiscoveredItem[] {
    const seenUrls = new Set<string>();
    const seenFingerprints = new Set<string>();
    const result: RawDiscoveredItem[] = [];

    for (const item of items) {
      if (seenUrls.has(item.url)) continue;

      const fingerprint = titleFingerprint(item.title);
      if (fingerprint && seenFingerprints.has(fingerprint)) continue;

      seenUrls.add(item.url);
      if (fingerprint) seenFingerprints.add(fingerprint);
      result.push(item);
    }

    return result;
  }
}
