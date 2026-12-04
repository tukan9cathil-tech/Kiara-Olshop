import { json, fail, cleanText, requireSameOrigin } from "../../_lib/http.js";
import { requireAdmin } from "../../_lib/auth.js";

const ALLOWED = new Set([
  "Pembayaran Terverifikasi",
  "Dibatalkan",
  "Diproses",
  "Dalam Pengiriman",
  "Selesai Diterima",
]);

export async function onRequestPatch({ env, request, params }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = await requireAdmin(request, env);
  if (auth.response) return auth.response;

  try {
    const orderId = cleanText(params.id, 100);
    const body = await request.json();
    const status = cleanText(body.status, 50);
    const resi = cleanText(body.resi_number || body.resiNumber, 100);
    const courier = cleanText(body.courier, 80);
    if (!orderId || !ALLOWED.has(status)) return fail("ID atau status pesanan tidak valid.");

    if (status === "Dalam Pengiriman" && (!resi || !courier)) {
      return fail("Nomor resi dan kurir wajib diisi sebelum pesanan dikirim.");
    }

    const current = await env.DB.prepare("SELECT id, status FROM orders WHERE id = ?")
      .bind(orderId).first();
    if (!current) return fail("Pesanan tidak ditemukan.", 404);

    if (status === "Dalam Pengiriman") {
      await env.DB.prepare(`
        UPDATE orders SET status = ?, resi_number = ?, courier = ? WHERE id = ?
      `).bind(status, resi, courier, orderId).run();
    } else {
      await env.DB.prepare("UPDATE orders SET status = ? WHERE id = ?")
        .bind(status, orderId).run();
    }
    return json({ ok: true, orderId, status });
  } catch (error) {
    console.error("order status update failed", error);
    const message = String(error?.message || "");
    if (message.includes("Transisi status pesanan")) {
      return fail("Perubahan status tidak diizinkan oleh alur pesanan.", 409);
    }
    return fail("Status pesanan gagal diperbarui.", 500);
  }
}
