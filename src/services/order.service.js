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
    const orderCode = `TNS-${Date.now().toString(36).toUpperCase()}${randomSuffix}`;

    const orderRes = await client.query(
      `INSERT INTO orders (
        order_code, customer_name, customer_phone, shipping_address, total_amount, status,
        source, payment_method, courier, shipping_cost, notes, maps_url
      ) VALUES ($1, $2, $3, $4, $5, 'PENDING', $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        orderCode,
        payload.customer_name,
        payload.customer_phone,
        payload.shipping_address,
        totalAmount,
        payload.source || 'Website',
        payload.payment_method || null,
        payload.courier || null,
        payload.shipping_cost ?? null,
        payload.notes || null,
        payload.maps_url || null,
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

const getAllOrders = async (orderCode) => {
  const ordersRes = orderCode
    ? await pool.query('SELECT * FROM orders WHERE order_code = $1', [orderCode])
    : await pool.query('SELECT * FROM orders ORDER BY created_at DESC, id DESC');

  if (ordersRes.rows.length === 0) return [];

  const orderIds = ordersRes.rows.map((o) => o.id);
  const itemsRes = await pool.query(
    `SELECT oi.id,
            oi.order_id,
            oi.product_variant_id,
            oi.quantity,
            oi.unit_price,
            pv.size,
            p.id AS product_id,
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
    if (order.status !== 'PENDING') {
      const err = new Error('Pesanan ini sudah dikonfirmasi atau dibatalkan.');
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

const normalizePhone = (phone) => String(phone || '').replace(/\D/g, '').replace(/^62/, '0');

// Pelanggan melihat pesanannya dengan kode pesanan + nomor WhatsApp
const trackOrder = async (orderCode, phone) => {
  const [order] = await getAllOrders(orderCode);
  if (!order || normalizePhone(order.customer_phone) !== normalizePhone(phone)) return null;
  return order;
};

const fail = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  throw err;
};

const updateOrder = async (orderId, changes) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const found = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = found.rows[0];
    if (!order) {
      await client.query('ROLLBACK');
      return null;
    }

    const next = { ...order };

    if (changes.shipping_cost !== undefined) {
      if (order.status !== 'PENDING') fail('Ongkir hanya bisa diubah sebelum pembayaran.');
      next.shipping_cost = changes.shipping_cost;
      next.courier = changes.courier;
    } else if (changes.tracking_number !== undefined) {
      if (order.status !== 'CONFIRMED') fail('Resi hanya bisa diisi setelah pembayaran dikonfirmasi.');
      next.tracking_number = changes.tracking_number;
      next.status = 'SHIPPED';
    } else if (changes.status === 'COMPLETED') {
      if (order.status !== 'SHIPPED') fail('Hanya pesanan yang sudah dikirim yang bisa diselesaikan.');
      next.status = 'COMPLETED';
    } else if (changes.status === 'CANCELLED') {
      if (!['PENDING', 'CONFIRMED'].includes(order.status)) fail('Pesanan ini tidak bisa dibatalkan.');
      // Stok hanya pernah dikurangi jika pembayaran sudah dikonfirmasi
      if (order.status === 'CONFIRMED') {
        await client.query(
          `UPDATE product_variants pv
           SET stock = pv.stock + oi.quantity
           FROM (SELECT product_variant_id, SUM(quantity)::int AS quantity
                 FROM order_items WHERE order_id = $1 GROUP BY product_variant_id) oi
           WHERE pv.id = oi.product_variant_id`,
          [orderId]
        );
      }
      next.status = 'CANCELLED';
    }

    const updated = await client.query(
      `UPDATE orders
       SET status = $1, shipping_cost = $2, courier = $3, tracking_number = $4
       WHERE id = $5
       RETURNING *`,
      [next.status, next.shipping_cost, next.courier, next.tracking_number, orderId]
    );

    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

// Pesanan dari WhatsApp atau DM yang dicatat admin
const createManualOrder = async ({ is_paid, ...payload }) => {
  const { order } = await createPendingOrder({
    ...payload,
    customer_phone: payload.customer_phone || '-',
    shipping_address: 'Pesanan Manual Admin',
    payment_method: 'Transfer / Manual',
    courier: 'Kurir Toko',
    shipping_cost: 0,
  });
  if (is_paid) await confirmOrderAndDeductStock(order.id);
  return order;
};

module.exports = {
  createPendingOrder,
  createManualOrder,
  trackOrder,
  updateOrder,
  getAllOrders,
  confirmOrderAndDeductStock,
};
