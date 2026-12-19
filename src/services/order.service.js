const pool = require('../config/database');
const dsService = require('./ds.service');

const PENDING_STATUSES = ['PENDING', 'WAITING_PAYMENT'];

const crypto = require('crypto');

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);

const formatDateId = (isoDate) => {
  if (!isoDate) return '-';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return '-';
  return dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const buildWhatsAppLink = (order, itemsDetail) => {
  const rawAdminPhone = (process.env.ADMIN_WHATSAPP_NUMBER || '6281234567890').replace(/\D/g, '');
  const itemLines = itemsDetail
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.product_name} (${item.color} - ${item.size}) x${item.quantity} - ${formatRupiah(item.unit_price * item.quantity)}`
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

const attachItemsToOrders = async (orders) => {
  if (orders.length === 0) return [];

  const orderIds = orders.map((o) => o.id);
  const itemsRes = await pool.query(
    `SELECT oi.id,
            oi.order_id,
            oi.product_variant_id,
            oi.quantity,
            oi.unit_price,
            pv.size,
            p.id AS product_id,
            p.name AS product_name,
            p.batch_name,
            COALESCE(NULLIF(TRIM(oi.color), ''), NULLIF(TRIM(p.color), ''), '') AS color,
            p.category,
            p.original_image_url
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

  return orders.map((order) => ({
    ...order,
    items: itemsMap[order.id] || [],
  }));
};

const createPendingOrder = async (payload) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let totalAmount = 0;
    const enrichedItems = [];

    // Gabungkan varian yang sama agar stok dicek terhadap total quantity
    const mergedInputs = new Map();
    for (const { product_variant_id, quantity, color } of payload.items) {
      const existing = mergedInputs.get(product_variant_id);
      if (existing) {
        existing.quantity += quantity;
        if (!existing.color && color) existing.color = String(color).trim();
      } else {
        mergedInputs.set(product_variant_id, {
          product_variant_id,
          quantity,
          color: String(color || '').trim(),
        });
      }
    }
    const items = [...mergedInputs.values()];

    for (const item of items) {
      const variantRes = await client.query(
        `SELECT pv.id AS variant_id,
                pv.size,
                pv.stock,
                p.id AS product_id,
                p.name AS product_name,
                p.batch_name,
                p.color,
                p.category,
                p.original_image_url,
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

      const resolvedColor = item.color || String(row.color || '').trim();
      if (!resolvedColor || resolvedColor.toLowerCase() === 'unknown') {
        const err = new Error(
          `Warna untuk produk "${row.product_name}" wajib diisi dan tidak boleh Unknown.`
        );
        err.statusCode = 400;
        throw err;
      }

      const unitPrice = Number(row.price);
      totalAmount += unitPrice * item.quantity;

      enrichedItems.push({
        product_variant_id: row.variant_id,
        product_id: row.product_id,
        product_name: row.product_name,
        batch_name: row.batch_name || 'Batch 1',
        color: resolvedColor,
        category: row.category || '',
        original_image_url: row.original_image_url || '',
        size: row.size,
        quantity: item.quantity,
        unit_price: unitPrice,
      });
    }

    // Kode acak 64-bit: pelacakan lewat kode tidak bisa ditebak
    const orderCode = `TNS-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    const initialStatus = payload.status === 'WAITING_PAYMENT' ? 'WAITING_PAYMENT' : 'PENDING';

    const orderRes = await client.query(
      `INSERT INTO orders (
        order_code, customer_name, customer_phone, shipping_address, total_amount, status,
        source, payment_method, payment_status, courier, shipping_cost, notes, maps_url, customer_user_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Menunggu', $9, $10, $11, $12, $13)
      RETURNING *`,
      [
        orderCode,
        payload.customer_name,
        payload.customer_phone,
        payload.shipping_address,
        totalAmount,
        initialStatus,
        payload.source || 'Website',
        payload.payment_method || 'Transfer Bank',
        payload.courier || null,
        payload.shipping_cost !== undefined ? payload.shipping_cost : null,
        payload.notes || null,
        payload.maps_url || null,
        payload.customer_user_id || null,
      ]
    );

    const createdOrder = orderRes.rows[0];

    for (const item of enrichedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, product_variant_id, quantity, unit_price, color)
         VALUES ($1, $2, $3, $4, $5)`,
        [createdOrder.id, item.product_variant_id, item.quantity, item.unit_price, item.color]
      );
    }

    await client.query('COMMIT');

    const waInfo = buildWhatsAppLink(createdOrder, enrichedItems);

    return {
      order: {
        ...createdOrder,
        items: enrichedItems,
      },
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

  return attachItemsToOrders(ordersRes.rows);
};

// Pelanggan melacak pesanannya dengan kode pesanan (kode acak, bertindak sebagai rahasia)
const getOrdersByCodes = async (codes = []) => {
  const cleanCodes = Array.from(
    new Set(
      codes
        .map((c) => String(c || '').trim().replace(/^#/, ''))
        .filter(Boolean)
    )
  ).slice(0, 20);

  if (cleanCodes.length === 0) return [];

  const ordersRes = await pool.query(
    `SELECT * FROM orders WHERE order_code = ANY($1::varchar[]) ORDER BY created_at DESC, id DESC`,
    [cleanCodes]
  );

  return attachItemsToOrders(ordersRes.rows);
};

const fail = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  throw err;
};

// Perubahan status mengikuti alur agar stok tidak bocor. Pembayaran hanya lewat /confirm.
const ALLOWED_TRANSITIONS = {
  PENDING: ['WAITING_PAYMENT', 'CANCELLED'],
  WAITING_PAYMENT: ['CANCELLED'],
  CONFIRMED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

const paymentStatusOf = (status) => {
  if (status === 'CANCELLED') return 'Dibatalkan';
  return PENDING_STATUSES.includes(status) ? 'Menunggu' : 'Lunas';
};

const updateOrder = async (orderId, changes) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const found = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    const order = found.rows[0];
    if (!order) fail('Pesanan tidak ditemukan.', 404);

    const next = { ...order };

    if (changes.shipping_cost !== undefined || changes.courier !== undefined) {
      if (!PENDING_STATUSES.includes(order.status)) fail('Ongkir hanya bisa diubah sebelum pembayaran.');
      if (changes.shipping_cost !== undefined) next.shipping_cost = changes.shipping_cost;
      if (changes.courier !== undefined) next.courier = changes.courier;
    }

    if (changes.tracking_number !== undefined) {
      if (!['CONFIRMED', 'SHIPPED'].includes(order.status)) {
        fail('Resi hanya bisa diisi setelah pembayaran dikonfirmasi.');
      }
      next.tracking_number = changes.tracking_number;
      if (order.status === 'CONFIRMED' && changes.status === undefined) next.status = 'SHIPPED';
    }

    if (changes.status !== undefined && changes.status !== order.status) {
      if (!ALLOWED_TRANSITIONS[order.status].includes(changes.status)) {
        fail(`Status tidak bisa diubah dari ${order.status} ke ${changes.status}.`);
      }
      next.status = changes.status;
    }

    if (next.status === 'SHIPPED' && !String(next.tracking_number || '').trim()) {
      fail('Isi nomor resi sebelum menandai pesanan dikirim.');
    }

    // Stok hanya pernah dikurangi jika pembayaran sudah dikonfirmasi
    if (next.status === 'CANCELLED' && order.status === 'CONFIRMED') {
      await client.query(
        `UPDATE product_variants pv
         SET stock = pv.stock + oi.quantity
         FROM (SELECT product_variant_id, SUM(quantity)::int AS quantity
               FROM order_items WHERE order_id = $1 GROUP BY product_variant_id) oi
         WHERE pv.id = oi.product_variant_id`,
        [orderId]
      );
    }

    const updated = await client.query(
      `UPDATE orders
       SET status = $1, shipping_cost = $2, courier = $3, tracking_number = $4, payment_status = $5
       WHERE id = $6
       RETURNING *`,
      [
        next.status,
        next.shipping_cost,
        next.courier,
        next.tracking_number,
        paymentStatusOf(next.status),
        orderId,
      ]
    );

    await client.query('COMMIT');

    const [enriched] = await attachItemsToOrders([updated.rows[0]]);
    return enriched;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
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
    if (order.status === 'CANCELLED') {
      const err = new Error('Pesanan yang dibatalkan tidak dapat dikonfirmasi.');
      err.statusCode = 400;
      throw err;
    }

    if (!PENDING_STATUSES.includes(order.status)) {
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
           payment_status = 'Lunas',
           confirmed_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [orderId]
    );

    await client.query('COMMIT');

    const [enrichedOrder] = await attachItemsToOrders([confirmedRes.rows[0]]);

    return {
      order: enrichedOrder,
      updated_variants: updatedVariants,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const getBatchDashboardData = async ({
  periodMode = 'batch',
  batch = 'Semua Batch',
  month = 'Semua Bulan',
  sizes = null,
  colors = null,
} = {}) => {
  const [rowsRes, stockedVariantsRes] = await Promise.all([
    pool.query(
      `SELECT o.id AS order_id,
              o.order_code,
              o.customer_name,
              o.status AS order_status,
              o.payment_status,
              o.source,
              o.created_at,
              oi.quantity,
              oi.unit_price,
              (oi.quantity * oi.unit_price) AS total_price,
              pv.size,
              p.name AS product_name,
              COALESCE(NULLIF(TRIM(p.batch_name), ''), 'Batch 1') AS batch,
              COALESCE(NULLIF(TRIM(oi.color), ''), NULLIF(TRIM(p.color), ''), 'Unknown') AS color
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN product_variants pv ON pv.id = oi.product_variant_id
       JOIN products p ON p.id = pv.product_id
       WHERE o.status <> 'CANCELLED'
       ORDER BY o.created_at DESC, oi.id ASC`
    ),
    pool.query(
      `SELECT pv.size,
              pv.stock,
              p.name AS product_name,
              COALESCE(NULLIF(TRIM(p.batch_name), ''), 'Batch 1') AS batch,
              COALESCE(NULLIF(TRIM(p.color), ''), 'Unknown') AS color
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE p.is_active = TRUE
         AND pv.stock > 0`
    ),
  ]);

  const rows = rowsRes.rows.map((r) => ({
    order_id: r.order_code || String(r.order_id),
    order_code: r.order_code || String(r.order_id),
    created_at: r.created_at ? new Date(r.created_at).toISOString() : '',
    date: formatDateId(r.created_at),
    customer_name: r.customer_name || 'Pelanggan',
    source: r.source || 'Website',
    order_status: r.order_status || 'PENDING',
    payment_status: r.payment_status || '',
    product_name: r.product_name || 'Produk T&S',
    batch: r.batch || 'Batch 1',
    size: String(r.size || 'M').trim().toUpperCase(),
    color: r.color || 'Unknown',
    quantity: Number(r.quantity) || 0,
    unit_price: Number(r.unit_price) || 0,
    total_price: Number(r.total_price) || 0,
  }));

  const stockedVariants = stockedVariantsRes.rows.map((v) => ({
    batch: v.batch || 'Batch 1',
    product_name: v.product_name || '',
    size: String(v.size || '').trim().toUpperCase(),
    color: v.color || 'Unknown',
    stock: Number(v.stock) || 0,
  }));

  // Seluruh perhitungan analitik (KPI, BQ 1.1-2.2, heatmap, tren batch)
  // dikerjakan oleh layanan Data Science (Pandas) melalui REST API.
  return dsService.computeBatchAnalytics({
    rows,
    stocked_variants: stockedVariants,
    period_mode: periodMode,
    batch,
    month,
    sizes,
    colors,
  });
};

module.exports = {
  createPendingOrder,
  getAllOrders,
  getOrdersByCodes,
  updateOrder,
  confirmOrderAndDeductStock,
  getBatchDashboardData,
};
