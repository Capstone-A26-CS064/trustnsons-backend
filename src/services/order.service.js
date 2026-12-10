const pool = require('../config/database');

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);

const buildWhatsAppLink = (order, itemsDetail) => {
  const rawAdminPhone = (process.env.ADMIN_WHATSAPP_NUMBER || '6281234567890').replace(/\D/g, '');
  const itemLines = itemsDetail
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.product_name} (${item.size}) x${item.quantity} - ${formatRupiah(item.unit_price * item.quantity)}`
    )
    .join('\n');

  const messageText = [
    `Halo Admin Trust & Sons, saya ingin konfirmasi pesanan baru:`,
    ``,
    `Kode Order: *${order.order_code}*`,
    `Nama: ${order.customer_name}`,
    `No. HP/WA: ${order.customer_phone}`,
    `Alamat: ${order.shipping_address}`,
    ``,
    `Detail Item:`,
    itemLines,
    ``,
    `Total Pembayaran: *${formatRupiah(order.total_amount)}*`,
    `Status Saat Ini: ${order.status}`,
  ].join('\n');

  const waUrl = `https://wa.me/${rawAdminPhone}?text=${encodeURIComponent(messageText)}`;
  return { wa_message: messageText, wa_url: waUrl };
};

const createPendingOrder = async (payload) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let totalAmount = 0;
    const enrichedItems = [];

    // Gabungkan varian yang sama agar stok dicek terhadap total quantity
    const quantities = new Map();
    for (const { product_variant_id, quantity } of payload.items) {
      quantities.set(product_variant_id, (quantities.get(product_variant_id) || 0) + quantity);
    }
    const items = [...quantities].map(([product_variant_id, quantity]) => ({
      product_variant_id,
      quantity,
    }));

    for (const item of items) {
      const variantRes = await client.query(
        `SELECT pv.id AS variant_id,
                pv.size,
                pv.stock,
                p.id AS product_id,
                p.name AS product_name,
                p.price,
                p.is_active
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.id = $1`,
        [item.product_variant_id]
      );

      if (variantRes.rows.length === 0) {
        const err = new Error(`Varian produk dengan ID ${item.product_variant_id} tidak ditemukan.`);
        err.statusCode = 404;
        throw err;
      }

      const row = variantRes.rows[0];
      if (!row.is_active) {
        const err = new Error(`Produk "${row.product_name}" sedang tidak aktif.`);
        err.statusCode = 400;
        throw err;
      }

      if (row.stock < item.quantity) {
        const err = new Error(
          `Stok tidak mencukupi untuk "${row.product_name}" ukuran ${row.size} (tersisa ${row.stock}).`
        );
        err.statusCode = 400;
        throw err;
      }

      const unitPrice = Number(row.price);
      totalAmount += unitPrice * item.quantity;

      enrichedItems.push({
        product_variant_id: row.variant_id,
        product_name: row.product_name,
        size: row.size,
        quantity: item.quantity,
        unit_price: unitPrice,
      });
    }

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderCode = `TNS-${Date.now()}-${randomSuffix}`;

    const orderRes = await client.query(
      `INSERT INTO orders (
        order_code, customer_name, customer_phone, shipping_address, total_amount, status
      ) VALUES ($1, $2, $3, $4, $5, 'PENDING')
      RETURNING *`,
      [
        orderCode,
        payload.customer_name,
        payload.customer_phone,
        payload.shipping_address,
        totalAmount,
      ]
    );

    const createdOrder = orderRes.rows[0];

    for (const item of enrichedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, product_variant_id, quantity, unit_price)
         VALUES ($1, $2, $3, $4)`,
        [createdOrder.id, item.product_variant_id, item.quantity, item.unit_price]
      );
    }

    await client.query('COMMIT');

    const waInfo = buildWhatsAppLink(createdOrder, enrichedItems);

    return {
      order: createdOrder,
      items: enrichedItems,
      whatsapp: waInfo,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const getAllOrders = async () => {
  const ordersRes = await pool.query(
    `SELECT * FROM orders ORDER BY created_at DESC, id DESC`
  );

  if (ordersRes.rows.length === 0) return [];

  const orderIds = ordersRes.rows.map((o) => o.id);
  const itemsRes = await pool.query(
    `SELECT oi.id,
            oi.order_id,
            oi.product_variant_id,
            oi.quantity,
            oi.unit_price,
            pv.size,
            p.name AS product_name
     FROM order_items oi
     JOIN product_variants pv ON pv.id = oi.product_variant_id
     JOIN products p ON p.id = pv.product_id
     WHERE oi.order_id = ANY($1::int[])
     ORDER BY oi.id ASC`,
    [orderIds]
  );

  const itemsMap = {};
  for (const item of itemsRes.rows) {
    if (!itemsMap[item.order_id]) itemsMap[item.order_id] = [];
    itemsMap[item.order_id].push(item);
  }

  return ordersRes.rows.map((order) => ({
    ...order,
    items: itemsMap[order.id] || [],
  }));
};

const confirmOrderAndDeductStock = async (orderId) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT * FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId]
    );

    if (orderRes.rows.length === 0) {
      const err = new Error('Pesanan tidak ditemukan.');
      err.statusCode = 404;
      throw err;
    }

    const order = orderRes.rows[0];
    if (order.status === 'CONFIRMED') {
      const err = new Error('Pesanan ini sudah dikonfirmasi sebelumnya.');
      err.statusCode = 400;
      throw err;
    }

    const itemsRes = await client.query(
      `SELECT oi.product_variant_id,
              oi.quantity,
              pv.size,
              pv.stock,
              p.name AS product_name
       FROM order_items oi
       JOIN product_variants pv ON pv.id = oi.product_variant_id
       JOIN products p ON p.id = pv.product_id
       WHERE oi.order_id = $1
       FOR UPDATE OF pv`,
      [orderId]
    );

    const updatedVariants = [];

    // Pesanan lama bisa punya baris ganda untuk varian yang sama
    const merged = new Map();
    for (const row of itemsRes.rows) {
      const found = merged.get(row.product_variant_id);
      if (found) found.quantity += row.quantity;
      else merged.set(row.product_variant_id, { ...row });
    }

    for (const item of merged.values()) {
      if (item.stock < item.quantity) {
        const err = new Error(
          `Stok tidak mencukupi untuk "${item.product_name}" ukuran ${item.size} saat konfirmasi (tersisa ${item.stock}, dibutuhkan ${item.quantity}).`
        );
        err.statusCode = 400;
        throw err;
      }

      const deductRes = await client.query(
        `UPDATE product_variants
         SET stock = stock - $1
         WHERE id = $2
         RETURNING id, product_id, size, stock`,
        [item.quantity, item.product_variant_id]
      );

      updatedVariants.push(deductRes.rows[0]);
    }

    const confirmedRes = await client.query(
      `UPDATE orders
       SET status = 'CONFIRMED',
           confirmed_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [orderId]
    );

    await client.query('COMMIT');

    return {
      order: confirmedRes.rows[0],
      updated_variants: updatedVariants,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  createPendingOrder,
  getAllOrders,
  confirmOrderAndDeductStock,
};
