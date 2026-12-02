export async function onRequestGet({ env }) {
  try {
    if (!env.DB) {
      return Response.json(
        { ok: false, error: "Binding D1 'DB' belum terpasang." },
        { status: 500 }
      );
    }

    const { results } = await env.DB
      .prepare("SELECT * FROM orders ORDER BY created_at DESC")
      .all();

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
    const orderId = body.id || `KNR-${Date.now().toString().slice(-6)}`;
    const customerName = (body.customerName || body.customer_name || "").trim();
    const customerPhone = (body.customerPhone || body.customer_phone || "").trim();
    const customerAddress = (body.customerAddress || body.customer_address || "").trim();
    const courier = (body.courier || "JNE Express").trim();
    const shippingFee = Number(body.shippingFee ?? body.shipping_fee ?? 0);
    const paymentMethod = (body.paymentMethod || body.payment_method || "Transfer Bank").trim();
    const items = Array.isArray(body.items) ? body.items : [];
    const status =
      body.mode === "SIMPAN" || body.status === "Tersimpan (Draft)"
        ? "Tersimpan (Draft)"
        : "Menunggu Pembayaran / Diproses";

    if (!customerName || items.length === 0) {
      return Response.json(
        { ok: false, error: "Nama pemesan dan minimal 1 item pesanan wajib ada." },
        { status: 400 }
      );
    }

    let subtotal = 0;
    for (const item of items) {
      const qty = Number(item.qty || 1);
      const unitPrice = Number(item.price ?? item.unit_price ?? 0);
      subtotal += qty * unitPrice;
    }

    const totalAmount = subtotal + shippingFee;
    const resiNumber =
      status === "Tersimpan (Draft)"
        ? "-"
        : `KNR${Math.floor(10000000 + Math.random() * 90000000)}`;

    const statements = [
      env.DB
        .prepare(
          `INSERT INTO orders (
            id, customer_name, customer_phone, customer_address,
            courier, shipping_fee, payment_method, total_amount, status, resi_number
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          orderId,
          customerName,
          customerPhone,
          customerAddress,
          courier,
          shippingFee,
          paymentMethod,
          totalAmount,
          status,
          resiNumber
        )
    ];

    for (const item of items) {
      const qty = Number(item.qty || 1);
      const unitPrice = Number(item.price ?? item.unit_price ?? 0);
      const productId = item.productId || item.product_id || null;
      const productName = (item.name || item.product_name || "Item KIARA").trim();

      statements.push(
        env.DB
          .prepare(
            `INSERT INTO order_items (
              order_id, product_id, product_name, qty, unit_price, subtotal
            ) VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(orderId, productId, productName, qty, unitPrice, qty * unitPrice)
      );

      if (status !== "Tersimpan (Draft)" && productId) {
        statements.push(
          env.DB
            .prepare("UPDATE products SET stock = MAX(0, stock - ?) WHERE id = ?")
            .bind(qty, productId)
        );
      }
    }

    if (status !== "Tersimpan (Draft)") {
      statements.push(
        env.DB
          .prepare(
            `INSERT INTO finance_journal (entry_type, description, amount, order_id)
             VALUES ('Pemasukan', ?, ?, ?)`
          )
          .bind(`Checkout Order #${orderId} (${customerName})`, totalAmount, orderId)
      );
    }

    await env.DB.batch(statements);

    return Response.json(
      {
        ok: true,
        orderId,
        totalAmount,
        status,
        resiNumber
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
