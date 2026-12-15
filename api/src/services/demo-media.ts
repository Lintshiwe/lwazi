import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from '../config';
import { db } from '../db';

interface DemoImage {
  key: string;
  caption: string;
  tags: string;
}

export const DEMO_IMAGES: DemoImage[] = [
  {
    key: 'salon',
    caption: 'Demo sample photo: barber giving a beard trim in a salon',
    tags: 'demo, sample, salon, haircut, barber',
  },
  {
    key: 'trades',
    caption: 'Demo sample photo: technician at work on a job',
    tags: 'demo, sample, trades, plumber, electrician',
  },
  {
    key: 'takeaway',
    caption: 'Demo sample photo: burger and chips for a takeaway menu',
    tags: 'demo, sample, takeaway, food, burger, menu',
  },
  {
    key: 'retail',
    caption: 'Demo sample photo: sneaker product shot for retail',
    tags: 'demo, sample, retail, product, shoes',
  },
];

/**
 * Copy bundled demonstration photos into a tenant's upload folder and register
 * them as ordinary MediaAsset rows. They behave like normal uploads so the
 * business can edit or delete them at any time.
 */
export async function seedDemoMedia(tenantId: string, templateKey?: string): Promise<number> {
  try {
    const existing = await db.mediaAsset.findFirst({
      where: { tenantId, tags: { contains: 'demo' } },
      select: { id: true },
    });
    if (existing) return 0;

    const assetsDir = path.resolve(__dirname, '../../assets/demo');
    const tenantDir = path.join(config.uploadDir, tenantId);
    mkdirSync(tenantDir, { recursive: true });

    const ordered = templateKey
      ? [...DEMO_IMAGES].sort((a, b) => Number(b.key === templateKey) - Number(a.key === templateKey))
      : DEMO_IMAGES;

    let created = 0;
    for (const image of ordered) {
      const source = path.join(assetsDir, `${image.key}.jpg`);
      if (!existsSync(source)) continue;
      const filename = `demo-${image.key}.jpg`;
      const target = path.join(tenantDir, filename);
      copyFileSync(source, target);
      const size = statSync(target).size;
      await db.mediaAsset.create({
        data: {
          tenantId,
          url: `/uploads/${tenantId}/${filename}`,
          filename,
          originalName: filename,
          mimetype: 'image/jpeg',
          kind: 'image',
          size,
          caption: image.caption,
          tags: image.tags,
        },
      });
      created += 1;
    }
    return created;
  } catch (err) {
    console.warn(`[demo-media] could not seed demo images: ${(err as Error).message}`);
    return 0;
  }
}
