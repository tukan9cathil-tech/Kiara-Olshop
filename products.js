import { json, fail, cleanText, randomId, requireSameOrigin } from "../_lib/http.js";
import { requireAdmin } from "../_lib/auth.js";

const MEDIA_TYPES = new Set(["image", "video"]);

function validMediaUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export async function onRequestGet({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  try {
    const url = new URL(request.url);
    const category = cleanText(url.searchParams.get("category"), 80);
    const rawLimit = Number(url.searchParams.get("limit") || 50);
    const rawOffset = Number(url.searchParams.get("offset") || 0);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 50;
    const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;
    let query = `
      SELECT id, name, category, kind, price, stock, media_type, media_url,
             description, is_active, created_at, updated_at
      FROM products WHERE is_active = 1
    `;
    const values = [];
    if (category) {
      query += " AND category = ?";
      values.push(category);
    }
    query += " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    values.push(limit, offset);
    const { results } = await env.DB.prepare(query).bind(...values).all();
    return json({ ok: true, data: results || [], limit, offset });
  } catch (error) {
    console.error("products get failed", error);
    return fail("Data produk tidak dapat dimuat.", 500);
  }
}

export async function onRequestPost({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = await requireAdmin(request, env);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const name = cleanText(body.name, 160);
    const category = cleanText(body.category, 80);
    const kind = cleanText(body.kind, 80);
    const price = Number(body.price);
    const stock = Number(body.stock);
    const mediaType = cleanText(body.media_type || body.mediaType || "image", 10);
    const mediaUrl = cleanText(body.media_url || body.mediaUrl, 2000);
    const description = cleanText(body.description, 3000);

    if (!name || !category || !kind) return fail("Nama, kategori, dan jenis produk wajib diisi.");
    if (!Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(stock) || stock < 0) {
      return fail("Harga dan stok harus bilangan bulat nol atau lebih.");
    }
    if (!MEDIA_TYPES.has(mediaType) || !validMediaUrl(mediaUrl)) {
      return fail("Jenis media atau URL media tidak valid. Gunakan URL HTTPS.");
    }

    const id = randomId("prd_");
    await env.DB.prepare(`
      INSERT INTO products
        (id, name, category, kind, price, stock, media_type, media_url, description, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).bind(id, name, category, kind, price, stock, mediaType, mediaUrl, description).run();

    return json({ ok: true, id }, 201);
  } catch (error) {
    console.error("products post failed", error);
    return fail("Produk gagal disimpan.", 500);
  }
}
