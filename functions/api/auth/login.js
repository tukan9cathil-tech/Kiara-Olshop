import { json, fail, cleanText, requireSameOrigin } from "../../_lib/http.js";
import { verifyPassword, createSession, sessionCookie } from "../../_lib/auth.js";

export async function onRequestPost({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  try {
    const body = await request.json();
    const email = cleanText(body.email, 190).toLowerCase();
    const password = body.password;
    if (!email || typeof password !== "string" || password.length > 200) {
      return fail("Email atau kata sandi tidak valid.", 400);
    }

    const user = await env.DB.prepare(`
      SELECT id, name, email, password_hash, role
      FROM users WHERE email = ? LIMIT 1
    `).bind(email).first();

    if (!user || !await verifyPassword(password, user.password_hash)) {
      return fail("Email atau kata sandi salah.", 401);
    }

    const token = await createSession(env.DB, user.id);
    return json(
      { ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role } },
      200,
      { "Set-Cookie": sessionCookie(token) }
    );
  } catch (error) {
    console.error("login failed", error);
    return fail("Login gagal. Silakan coba lagi.", 500);
  }
}
