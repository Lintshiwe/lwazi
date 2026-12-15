export interface PickableMedia {
  id: string;
  kind: string;
  filename?: string | null;
  caption?: string | null;
  tags?: string | null;
}

const BRAND_ASSET_RE = /\b(logo|founder|about\s+us|our\s+story|brand\s+story|team\s+photo|profile\s+photo|portrait|tumelo)\b/i;

/** True for logos, founder portraits and brand-story assets that are not product photos. */
export function isBrandMedia(asset: PickableMedia): boolean {
  const haystack = `${asset.tags || ''} ${asset.filename || ''} ${asset.caption || ''}`;
  return BRAND_ASSET_RE.test(haystack);
}

/** True when the customer explicitly asks about the logo, founder, owner or team. */
export function asksForBrandAsset(text: string | null | undefined): boolean {
  if (!text) return false;
  const clean = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  return /\b(logo|founder|owner|team|profile\s+photo|about\s+us|our\s+story|brand\s+story|who\s+(?:started|owns|founded)|tumelo)\b/i.test(
    clean
  );
}

/** True when a customer is asking to see pictures, photos, products or a catalogue. */
export function isImageRequest(text: string | null | undefined): boolean {
  if (!text) return false;
  const clean = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  if (!clean) return false;
  if (/\b(images?|photos?|pictures?|pics?|gallery|visuals?|catalog(?:ue)?|brochure)\b/i.test(clean)) return true;
  if (
    /\b(show|send|see|view|display|look\s+at|want|need|love|like|can\s+i\s+get|could\s+i\s+get|may\s+i\s+see)\b.{0,35}\b(products?|range|items?|them|more|what\s+you\s+have)\b/i.test(
      clean
    )
  ) {
    return true;
  }
  return /\b(would\s+love\s+to\s+see|want\s+to\s+see|like\s+to\s+see|let\s+me\s+see)\b/i.test(clean);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mediaTags(asset: PickableMedia): string[] {
  return (asset.tags || '')
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 2 && !['born2b', 'brand', 'product', 'products'].includes(tag));
}

/**
 * Pick media assets for an AI reply. Explicit AI ids win, but brand assets
 * (logo, founder, team) are never sent for product/image requests unless the
 * customer explicitly asked for them. Without explicit ids, image requests
 * deterministically return matching product assets, or all product visuals.
 */
export function pickMediaAssets<T extends PickableMedia>(params: {
  media: T[];
  explicitIds?: string[];
  explicitId?: string | null;
  userText: string;
}): T[] {
  const { media, explicitIds = [], explicitId = null, userText } = params;
  const allowBrand = asksForBrandAsset(userText);
  const byId = new Map(media.map((item) => [item.id, item]));

  const explicit: T[] = [];
  const addExplicit = (id: string | null | undefined) => {
    if (!id) return;
    const found = byId.get(id.trim());
    if (!found) return;
    if (!allowBrand && isBrandMedia(found)) return;
    if (!explicit.some((item) => item.id === found.id)) explicit.push(found);
  };
  for (const id of explicitIds) addExplicit(id);
  addExplicit(explicitId);
  const cleaned = userText.replace(/https?:\/\/\S+/gi, ' ').toLowerCase();
  const productPool: T[] = media.filter((item) => allowBrand || !isBrandMedia(item));
  if (explicit.length > 0) {
    // If the customer named a specific product, keep only AI-selected assets that match it.
    const matchingIds = new Set(
      productPool
        .filter((item) => mediaTags(item).some((tag) => new RegExp(`(^|[^a-z0-9])${escapeRegExp(tag)}([^a-z0-9]|$)`).test(cleaned)))
        .map((item) => item.id)
    );
    if (matchingIds.size > 0) {
      const narrowed = explicit.filter((item) => matchingIds.has(item.id));
      if (narrowed.length > 0) return narrowed.slice(0, 8);
    }
    return explicit.slice(0, 8);
  }

  if (!isImageRequest(userText)) return [];

  const scored = productPool
    .map((item) => ({
      item,
      score: mediaTags(item).filter((tag) => new RegExp(`(^|[^a-z0-9])${escapeRegExp(tag)}([^a-z0-9]|$)`).test(cleaned)).length,
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length > 0) return scored.slice(0, 6).map((entry) => entry.item);

  const productVisuals = productPool.filter((item) => item.kind === 'image' || item.kind === 'video');
  return productVisuals.slice(0, 8);
}
