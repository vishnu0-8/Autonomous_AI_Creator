import 'server-only';

import type { RawDiscoveredItem } from '@/lib/discovery/types';

const TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'src'];

function normalizeUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    TRACKING_PARAMS.forEach((param) => parsed.searchParams.delete(param));
    parsed.hash = '';
    let result = parsed.toString();
    if (result.endsWith('/') && parsed.pathname !== '/') {
      result = result.slice(0, -1);
    }
    return result;
  } catch {
    return null;
  }
}

function normalizePublishedAt(raw: string | null): string | null {
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Normalizes raw items from any source into one consistent, storable shape. */
export class TopicNormalizer {
  normalize(item: RawDiscoveredItem): RawDiscoveredItem | null {
    const canonicalUrl = normalizeUrl(item.url);
    if (!canonicalUrl) return null;

    const title = item.title?.trim().replace(/\s+/g, ' ') ?? '';
    if (!title) return null;

    return {
      ...item,
      url: canonicalUrl,
      title,
      summary: item.summary?.trim().replace(/\s+/g, ' ') ?? '',
      publishedAt: normalizePublishedAt(item.publishedAt),
    };
  }

  normalizeAll(items: RawDiscoveredItem[]): RawDiscoveredItem[] {
    return items
      .map((item) => this.normalize(item))
      .filter((item): item is RawDiscoveredItem => item !== null);
  }
}
