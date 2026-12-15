import { describe, expect, it } from 'vitest';
import { asksForBrandAsset, isBrandMedia, isImageRequest, pickMediaAssets } from './media-picker';

const media = [
  { id: 'logo', kind: 'image', filename: 'born2b-logo.jpg', caption: 'Logo', tags: 'born2b, logo, brand, beauty of life' },
  { id: 'founder', kind: 'image', filename: 'founder.jpg', caption: 'Founder portrait', tags: 'founder, about us, our story, tumelo' },
  { id: 'bath', kind: 'image', filename: 'bath.jpg', caption: 'Bath bombs photo', tags: 'bath bombs, bath' },
  { id: 'spray', kind: 'image', filename: 'spray.jpg', caption: 'Peach room spray', tags: 'room spray, peach, vanilla' },
  { id: 'amenities', kind: 'image', filename: 'amenities.jpg', caption: 'Hotel amenities', tags: 'amenities, hotel, guesthouse' },
];

describe('media picker', () => {
  it('identifies brand assets separately from product media', () => {
    expect(isBrandMedia(media[0])).toBe(true);
    expect(isBrandMedia(media[1])).toBe(true);
    expect(isBrandMedia(media[2])).toBe(false);
    expect(isBrandMedia(media[4])).toBe(false);
  });

  it('detects image and product photo requests', () => {
    expect(isImageRequest('Show me all your images')).toBe(true);
    expect(isImageRequest('Any images?')).toBe(true);
    expect(isImageRequest('I would love to see')).toBe(true);
    expect(isImageRequest('Can I get pictures of the products?')).toBe(true);
    expect(isImageRequest('How much is a bath bomb?')).toBe(false);
    expect(isImageRequest('Products & price list (link: https://born2b.co.za/#b2b-products)')).toBe(false);
  });

  it('returns matching product photos and never founder/logo for generic image requests', () => {
    const all = pickMediaAssets({ media, userText: 'Show me all your images' });
    expect(all.map((m) => m.id)).toEqual(['bath', 'spray', 'amenities']);
    const specific = pickMediaAssets({ media, userText: 'Can I see your bath bombs photos?' });
    expect(specific.map((m) => m.id)).toEqual(['bath']);
  });

  it('drops AI-selected brand assets unless the customer asked for the logo or founder', () => {
    const filtered = pickMediaAssets({
      media,
      explicitIds: ['founder', 'logo', 'bath'],
      userText: 'Send me photos of your products',
    });
    expect(filtered.map((m) => m.id)).toEqual(['bath']);
    const asked = pickMediaAssets({ media, explicitIds: ['founder'], userText: 'Show me a photo of the founder' });
    expect(asked.map((m) => m.id)).toEqual(['founder']);
    expect(asksForBrandAsset('Show me the founder')).toBe(true);
    expect(asksForBrandAsset('Products & price list (link: https://born2b.co.za)')).toBe(false);
  });

  it('narrows AI-selected products to the specific product the customer named', () => {
    const picked = pickMediaAssets({
      media,
      explicitIds: ['bath', 'spray'],
      userText: 'Can I see photos of the bath bombs?',
    });
    expect(picked.map((m) => m.id)).toEqual(['bath']);
  });

  it('does not send images for non-image menu selections', () => {
    expect(
      pickMediaAssets({ media, userText: 'Products & price list (link: https://born2b.co.za/#b2b-products)' })
    ).toEqual([]);
  });
});
