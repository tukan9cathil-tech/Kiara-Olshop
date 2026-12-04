export function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

export function fail(message, status = 400) {
  return json({ ok: false, error: message }, status);
}

export function cleanText(value, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function isSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true; // Non-browser clients may omit Origin; authentication still required.
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function requireSameOrigin(request) {
  return isSameOrigin(request) ? null : fail("Permintaan lintas situs ditolak.", 403);
}

export function randomId(prefix = "") {
  return prefix + crypto.randomUUID().replaceAll("-", "");
}
