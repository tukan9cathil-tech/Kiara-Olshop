export async function onRequestGet({ env, request }) {
  try {
    if (!env.DB) {
      return Response.json(
        { ok: false, error: "Binding D1 'DB' belum terpasang." },
        { status: 500 }
      );
    }

    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");

    let stmt;
    if (category && category !== "ALL") {
      stmt = env.DB
        .prepare("SELECT * FROM products WHERE is_active = 1 AND category = ? ORDER BY created_at DESC")
        .bind(category);
    } else {
      stmt = env.DB
        .prepare("SELECT * FROM products WHERE is_active = 1 ORDER BY created_at DESC");
    }

    const { results } = await stmt.all();
    return Response.json({ ok: true, data: results || [] });
  } catch (err) {
    return Response.json(
      { ok: false, error: err.message },
      { status: 500 }
    );
  }
}

export async function onRequestPost({ env, request }) {
  try {
    if (!env.DB) {
      return Response.json(
        { ok: false, error: "Binding D1 'DB' belum terpasang." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const id = body.id || `prd-${Date.now()}`;
    const name = (body.name || "").trim();
    const category = (body.category || "Produk Komersial").trim();
    const kind = (body.kind || "Fisik (Kirim Kurir)").trim();
    const price = Number(body.price || 0);
    const stock = Number(body.stock || 0);
    const mediaType = (body.mediaType || body.media_type || "image").trim();
    const mediaUrl = (
      body.mediaUrl ||
      body.media_url ||
      "https://placehold.co/600x400/10b981/ffffff?text=KIARA+Nutriverse"
    ).trim();
    const description = (body.description || body.desc || "").trim();

    if (!name) {
      return Response.json(
        { ok: false, error: "Nama produk wajib diisi." },
        { status: 400 }
      );
    }

    await env.DB
      .prepare(
        `INSERT INTO products (
          id, name, category, kind, price, stock, media_type, media_url, description
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, name, category, kind, price, stock, mediaType, mediaUrl, description)
      .run();

    return Response.json(
      {
        ok: true,
        id,
        message: "Produk berhasil disimpan ke database D1."
      },
      { status: 201 }
    );
  } catch (err) {
    return Response.json(
      { ok: false, error: err.message },
      { status: 500 }
    );
  }
}
