import type { NextApiRequest, NextApiResponse } from 'next';
import { db } from '../../../config/database';
import { API_CONFIG } from '../../../config/api';
import { requireSuperAdmin } from '../../../utils/orders/require-super-admin';

// "2 side" products: products.image_back holds a separate back design. The file itself
// is uploaded beforehand through /api/upload-image (storage "images"); this route only
// reads/saves the path and refreshes the storefront /products/<slug>__2_side/* pages.

// Same shape as products.image.original; the api-ids /media route needs exactly two folders.
const IMAGE_BACK_PATTERN = /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+\.(png|webp)$/;

const parseImageOriginal = (image: unknown): string => {
  try {
    const parsed = typeof image === 'string' ? JSON.parse(image) : image;
    return typeof (parsed as any)?.original === 'string' ? (parsed as any).original : '';
  } catch {
    return '';
  }
};

const loadProduct = async (key: { id?: number; slug?: string }) => {
  const [rows]: any = key.id
    ? await db.query('SELECT id, slug, name, image, image_back FROM products WHERE id = ? LIMIT 1', [key.id])
    : await db.query('SELECT id, slug, name, image, image_back FROM products WHERE slug = ? LIMIT 1', [key.slug]);
  const row = rows?.[0];
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    image: parseImageOriginal(row.image),
    image_back: row.image_back || null,
  };
};

const revalidateShop = async (slug: string) => {
  try {
    const response = await fetch(`${API_CONFIG.SITE_URL}/api/revalidate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, twoSide: true }),
    });
    return response.ok;
  } catch (error) {
    console.error('two-side: shop revalidate failed', error);
    return false;
  }
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  if (!(await requireSuperAdmin(req, res))) return;

  // GET also accepts ?slug= : the admin edit page URL is /products/<slug>/edit
  const slug = req.method === 'GET' && typeof req.query.slug === 'string' ? req.query.slug : '';
  const id = Number(req.method === 'GET' ? req.query.id : req.body?.id);
  if (!slug && (!Number.isInteger(id) || id <= 0)) {
    return res.status(400).json({ error: 'Invalid product id' });
  }

  try {
    if (req.method === 'GET') {
      const product = await loadProduct(slug ? { slug } : { id });
      if (!product) return res.status(404).json({ error: 'Product not found' });
      return res.status(200).json(product);
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const rawImageBack = req.body?.image_back;
    const imageBack = typeof rawImageBack === 'string' && rawImageBack.trim() ? rawImageBack.trim() : null;
    if (imageBack && (!IMAGE_BACK_PATTERN.test(imageBack) || imageBack.includes('..'))) {
      return res.status(400).json({ error: 'Invalid back image path (expected folder/folder/file.png|webp)' });
    }

    const product = await loadProduct({ id });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    // Only the column changes; the previous back file stays on disk (new uploads get new names).
    await db.query('UPDATE products SET image_back = ? WHERE id = ?', [imageBack, id]);
    const revalidated = await revalidateShop(product.slug);

    return res.status(200).json({ ...product, image_back: imageBack, revalidated });
  } catch (error: any) {
    if (error?.code === 'ER_BAD_FIELD_ERROR') {
      return res.status(500).json({
        error: 'Column products.image_back is missing. Run migration 2026_12_11_000001_add_image_back_to_products.',
      });
    }
    console.error('two-side API error', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
