import { json, fail, cleanText, requireSameOrigin, randomId } from "../../_lib/http.js";
import { hashPassword } from "../../_lib/auth.js";

export async function onRequestPost({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  if (!env.ADMIN_BOOTSTRAP_SECRET) return fail("Secret bootstrap belum dikonfigurasi.", 503);
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  try {
    const body = await request.json();
    const supplied = typeof body.secret === "string" ? body.secret : "";
    if (!supplied || supplied.length > 300) return fail("Secret tidak valid.", 403);

    const expectedBytes = new TextEncoder().encode(env.ADMIN_BOOTSTRAP_SECRET);
    const suppliedBytes = new TextEncoder().encode(supplied);
    let diff = expectedBytes.length ^ suppliedBytes.length;
    const max = Math.max(expectedBytes.length, suppliedBytes.length);
    for (let i = 0; i < max; i++) diff |= (expectedBytes[i] || 0) ^ (suppliedBytes[i] || 0);
    if (diff !== 0) return fail("Secret tidak valid.", 403);

    const adminCount = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'admin'"
    ).first();
    if (Number(adminCount?.total || 0) > 0) return fail("Admin sudah dibuat; bootstrap ditutup.", 409);

    const name = cleanText(body.name, 100);
    const email = cleanText(body.email, 190).toLowerCase();
    const password = body.password;
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail("Nama atau format email tidak valid.");
    }
    if (typeof password !== "string" || password.length < 12 || password.length > 200) {
      return fail("Kata sandi admin minimal 12 karakter.");
    }
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
    if (existing) return fail("Email sudah digunakan.", 409);

    const id = randomId("usr_");
    const passwordHash = await hashPassword(password);
    await env.DB.prepare(`
      INSERT INTO users (id, name, email, password_hash, oauth_provider, role)
      VALUES (?, ?, ?, ?, 'email', 'admin')
    `).bind(id, name, email, passwordHash).run();

    return json({ ok: true, message: "Admin pertama berhasil dibuat. Hapus secret bootstrap setelah ini." }, 201);
  } catch (error) {
    console.error("admin bootstrap failed", error);
    return fail("Bootstrap admin gagal.", 500);
  }
}
