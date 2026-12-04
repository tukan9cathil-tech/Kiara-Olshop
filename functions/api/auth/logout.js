import { json, fail, requireSameOrigin } from "../../_lib/http.js";
import { deleteCurrentSession, clearSessionCookie } from "../../_lib/auth.js";

export async function onRequestPost({ env, request }) {
  if (!env.DB) return fail("Database belum terhubung.", 500);
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    await deleteCurrentSession(request, env);
    return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
  } catch (error) {
    console.error("logout failed", error);
    return fail("Logout gagal.", 500);
  }
}
