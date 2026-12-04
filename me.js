import { json } from "../../_lib/http.js";
import { getSessionUser } from "../../_lib/auth.js";

export async function onRequestGet({ env, request }) {
  if (!env.DB) return json({ ok: false, error: "Database belum terhubung." }, 500);
  try {
    const user = await getSessionUser(request, env);
    return user
      ? json({ ok: true, user })
      : json({ ok: false, user: null }, 401);
  } catch (error) {
    console.error("session lookup failed", error);
    return json({ ok: false, error: "Pemeriksaan sesi gagal." }, 500);
  }
}
