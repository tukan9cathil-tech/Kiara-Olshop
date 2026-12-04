import { json, fail, cleanText, requireSameOrigin, randomId } from "../../_lib/http.js";
import { hashPassword, createSession, sessionCookie } from "../../_lib/auth.js";

export async function onRequestPost({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  try {
    const body = await request.json();
    const name = cleanText(body.name, 100);
    const email = cleanText(body.email, 190).toLowerCase();
    const phone = cleanText(body.phone, 30);
    const password = body.password;

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail("Nama atau format email tidak valid.");
    }
    if (typeof password !== "string" || password.length < 10 || password.length > 200) {
      return fail("Kata sandi harus 10–200 karakter.");
    }

    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
    if (existing) return fail("Email sudah terdaftar.", 409);

    const id = randomId("usr_");
    const passwordHash = await hashPassword(password);
    await env.DB.prepare(`
      INSERT INTO users (id, name, email, password_hash, oauth_provider, role, phone)
      VALUES (?, ?, ?, ?, 'email', 'user', ?)
    `).bind(id, name, email, passwordHash, phone || null).run();

    const token = await createSession(env.DB, id);
    return json(
      { ok: true, user: { id, name, email, role: "user" } },
      201,
      { "Set-Cookie": sessionCookie(token) }
    );
  } catch (error) {
    console.error("register failed", error);
    return fail("Pendaftaran gagal. Periksa data dan coba lagi.", 500);
  }
}
