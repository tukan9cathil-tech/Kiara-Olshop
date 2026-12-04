import { json } from "../_lib/http.js";

export async function onRequestGet({ env }) {
  if (!env.DB) {
    return json({ ok: false, error: "Binding D1 'DB' belum terpasang." }, 500);
  }
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) AS total_products FROM products").first();
    const sessions = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM sqlite_master WHERE type='table' AND name='sessions'"
    ).first();
    return json({
      ok: true,
      service: "KIARA Nutriverse API",
      database: "connected",
      total_products: row?.total_products ?? 0,
      sessions_table: Number(sessions?.total ?? 0) === 1 ? "ready" : "migration_required",
    });
  } catch (error) {
    console.error("health check failed", error);
    return json({ ok: false, error: "Pemeriksaan database gagal." }, 500);
  }
}
