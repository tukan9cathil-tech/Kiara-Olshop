import { json, fail, cleanText, randomId, requireSameOrigin } from "../_lib/http.js";
import { requireUser, requireAdmin } from "../_lib/auth.js";

export async function onRequestGet({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  const auth = await requireUser(request, env);
  if (auth.response) return auth.response;

  try {
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 30);
    const rawOffset = Number(url.searchParams.get("offset") || 0);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 30;
    const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;
    let query;
    let stmt;
    if (auth.user.role === "admin") {
      query = `
        SELECT id, user_id, customer_name, customer_phone, customer_address,
               courier, shipping_fee, payment_method, total_amount, status,
               resi_number, order_date, created_at
        FROM orders ORDER BY created_at DESC LIMIT ? OFFSET ?
      `;
      stmt = env.DB.prepare(query).bind(limit, offset);
    } else {
      query = `
        SELECT id, user_id, customer_name, customer_phone, customer_address,
               courier, shipping_fee, payment_method, total_amount, status,
               resi_number, order_date, created_at
        FROM orders WHERE user_id = ?
        ORDER BY created_at DESC LIMIT ? OFFSET ?
      `;
      stmt = env.DB.prepare(query).bind(auth.user.id, limit, offset);
    }
    const { results } = await stmt.all();
    return json({ ok: true, data: results || [], limit, offset });
  } catch (error) {
    console.error("orders get failed", error);
    return fail("Data pesanan tidak dapat dimuat.", 500);
  }
}

export async function onRequestPost({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = await requireUser(request, env);
  if (auth.response) return auth.response;

  try {
    const body = await request.json();
    const customerName = cleanText(body.customer_name || body.customerName, 120);
    const customerPhone = cleanText(body.customer_phone || body.customerPhone, 30);
    const customerAddress = cleanText(body.customer_address || body.customerAddress, 1000);
    const paymentMethod = cleanText(body.payment_method || body.paymentMethod || "Transfer Bank", 40);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!customerName || !customerPhone || !customerAddress) {
      return fail("Nama, nomor telepon, dan alamat pengiriman wajib diisi.");
    }
    if (rawItems.length < 1 || rawItems.length > 30) return fail("Pesanan harus berisi 1–30 baris produk.");
    if (!["Transfer Bank", "COD"].includes(paymentMethod)) return fail("Metode pembayaran tidak didukung.");

    // Aggregate duplicate product IDs so stock is checked once for the total quantity.
    const quantities = new Map();
    for (const item of rawItems) {
      const productId = cleanText(item.product_id || item.productId, 100);
      const qty = Number(item.qty);
      if (!productId || !Number.isSafeInteger(qty) || qty < 1 || qty > 99) {
        return fail("Produk atau jumlah barang tidak valid.");
      }
      quantities.set(productId, (quantities.get(productId) || 0) + qty);
    }
    for (const qty of quantities.values()) {
      if (qty > 99) return fail("Jumlah produk melebihi batas per pesanan.");
    }

    const productIds = [...quantities.keys()];
    const placeholders = productIds.map(() => "?").join(",");
    const { results: products } = await env.DB.prepare(`
      SELECT id, name, price, stock, is_active
      FROM products WHERE id IN (${placeholders})
    `).bind(...productIds).all();

    if (!products || products.length !== productIds.length) return fail("Ada produk yang tidak ditemukan.", 404);

    const productMap = new Map(products.map(p => [p.id, p]));
    let subtotal = 0;
    const lines = [];
    for (const [productId, qty] of quantities) {
      const product = productMap.get(productId);
      if (!product || product.is_active !== 1) return fail("Ada produk yang sudah tidak aktif.", 409);
      if (!Number.isSafeInteger(product.price) || product.price < 0 ||
          !Number.isSafeInteger(product.stock) || product.stock < 0) {
        return fail("Data harga atau stok produk tidak valid.", 409);
      }
      if (product.stock < qty) return fail(`Stok ${product.name} tidak mencukupi.`, 409);
      const lineSubtotal = product.price * qty;
      if (!Number.isSafeInteger(lineSubtotal)) return fail("Nilai pesanan tidak valid.");
      subtotal += lineSubtotal;
      lines.push({ product, qty, lineSubtotal });
    }

    // Shipping is server-configured, never trusted from the browser.
    const shippingFee = Number(env.DEFAULT_SHIPPING_FEE ?? 0);
    if (!Number.isSafeInteger(shippingFee) || shippingFee < 0) {
      console.error("Invalid DEFAULT_SHIPPING_FEE configuration");
      return fail("Konfigurasi ongkir belum valid.", 500);
    }
    const totalAmount = subtotal + shippingFee;
    if (!Number.isSafeInteger(totalAmount)) return fail("Total pesanan terlalu besar.");

    const orderId = randomId("KNR-");
    const statements = [
      env.DB.prepare(`
        INSERT INTO orders
          (id, user_id, customer_name, customer_phone, customer_address,
           courier, shipping_fee, payment_method, total_amount, status, resi_number)
        VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, 'Menunggu Pembayaran', '')
      `).bind(orderId, auth.user.id, customerName, customerPhone, customerAddress,
              shippingFee, paymentMethod, totalAmount)
    ];

    // In the D1 batch transaction: insert line (stock validation trigger),
    // then decrement stock. No browser-supplied price/name is used.
    for (const line of lines) {
      statements.push(env.DB.prepare(`
        INSERT INTO order_items
          (order_id, product_id, product_name, qty, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(orderId, line.product.id, line.product.name, line.qty,
              line.product.price, line.lineSubtotal));

      statements.push(env.DB.prepare(`
        UPDATE products
        SET stock = stock - ?, updated_at = datetime('now')
        WHERE id = ? AND is_active = 1 AND stock >= ?
      `).bind(line.qty, line.product.id, line.qty));
    }

    await env.DB.batch(statements);
    return json({ ok: true, orderId, subtotal, shippingFee, totalAmount,
                  status: "Menunggu Pembayaran" }, 201);
  } catch (error) {
    console.error("orders post failed", error);
    const message = String(error?.message || "");
    if (message.includes("Stok produk") || message.includes("Stok produk tidak mencukupi")) {
      return fail("Stok berubah atau tidak mencukupi. Silakan muat ulang keranjang.", 409);
    }
    return fail("Pesanan gagal dibuat. Periksa kembali data dan stok produk.", 500);
  }
}
