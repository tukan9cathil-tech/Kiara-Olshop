export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      return Response.json(
        {
          ok: false,
          error: "Binding D1 'DB' belum terhubung. Cek Settings > Bindings di proyek Pages lalu Redeploy."
        },
        { status: 500 }
      );
    }

    const row = await env.DB
      .prepare("SELECT COUNT(*) AS total_products FROM products")
      .first();

    return Response.json({
      ok: true,
      service: "KIARA Nutriverse API",
      database: "Cloudflare D1 terhubung",
      total_products: row?.total_products ?? 0
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err.message },
      { status: 500 }
    );
  }
}
