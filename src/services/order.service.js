const pool = require('../config/database');

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const UNPICKED_STATUSES = new Set(['PENDING', 'WAITING_PAYMENT']);

let ensureColumnsPromise = null;

const ensureOrderDetailColumns = async () => {
  if (!ensureColumnsPromise) {
    ensureColumnsPromise = (async () => {
      await pool.query(
        `ALTER TABLE orders
         ADD COLUMN IF NOT EXISTS source VARCHAR(30) NOT NULL DEFAULT 'Website',
         ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) NOT NULL DEFAULT 'Transfer Bank',
         ADD COLUMN IF NOT EXISTS payment_status VARCHAR(30) NOT NULL DEFAULT 'Menunggu',
         ADD COLUMN IF NOT EXISTS courier VARCHAR(80),
         ADD COLUMN IF NOT EXISTS shipping_cost INTEGER,
         ADD COLUMN IF NOT EXISTS tracking_number VARCHAR(100),
         ADD COLUMN IF NOT EXISTS notes TEXT,
         ADD COLUMN IF NOT EXISTS maps_url TEXT,
         ADD COLUMN IF NOT EXISTS customer_user_id VARCHAR(120)`
      );
      await pool.query(
        `ALTER TABLE order_items
         ADD COLUMN IF NOT EXISTS color VARCHAR(50)`
      );
      await pool.query(
        `UPDATE products
         SET color = CASE
           WHEN LOWER(name) LIKE '%fortis%' THEN 'Hitam'
           WHEN LOWER(name) LIKE '%heritage%' THEN 'Hitam'
           WHEN LOWER(name) LIKE '%#white%' OR LOWER(name) LIKE '%putih%' THEN 'Putih'
           WHEN LOWER(name) LIKE '%#black%' OR LOWER(name) LIKE '%hitam%' THEN 'Hitam'
           WHEN LOWER(name) LIKE '%#navy%' OR LOWER(name) LIKE '%navy%' THEN 'Navy'
           ELSE color
         END
         WHERE color IS NULL OR TRIM(color) = ''`
      );
      await pool.query(
        `UPDATE order_items oi
         SET color = p.color
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE pv.id = oi.product_variant_id
           AND (oi.color IS NULL OR TRIM(oi.color) = '')
           AND p.color IS NOT NULL
           AND TRIM(p.color) <> ''`
      );
    })().catch((err) => {
      // Jika user DB tidak punya izin DDL, biarkan query tetap berjalan jika migrasi sudah diterapkan
      ensureColumnsPromise = null;
      console.warn('Info sinkronisasi kolom detail orders:', err.message);
    });
  }
  return ensureColumnsPromise;
};

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);

const extractBatchNum = (batchName) => {
  const match = String(batchName || '').match(/(\d+)/);
  return match ? Number(match[1]) : 0;
};

const sizeOrderIndex = (size) => {
  const idx = SIZE_ORDER.indexOf(String(size || '').toUpperCase());
  return idx === -1 ? 99 : idx;
};

const round1 = (val) => Math.round((Number(val) || 0) * 10) / 10;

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
  await ensureOrderDetailColumns();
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

    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderCode = `TNS-${Date.now()}-${randomSuffix}`;
    const initialStatus = payload.status || 'PENDING';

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
  await ensureOrderDetailColumns();
  const ordersRes = await pool.query(
    `SELECT * FROM orders ORDER BY created_at DESC, id DESC`
  );

  return attachItemsToOrders(ordersRes.rows);
};

const getOrdersByCodes = async (codes = []) => {
  await ensureOrderDetailColumns();
  const cleanCodes = Array.from(
    new Set(
      codes
        .map((c) => String(c || '').trim().replace(/^#/, ''))
        .filter(Boolean)
    )
  ).slice(0, 50);

  if (cleanCodes.length === 0) return [];

  const ordersRes = await pool.query(
    `SELECT * FROM orders WHERE order_code = ANY($1::varchar[]) ORDER BY created_at DESC, id DESC`,
    [cleanCodes]
  );

  return attachItemsToOrders(ordersRes.rows);
};

const updateOrder = async (orderId, payload) => {
  await ensureOrderDetailColumns();
  const existingRes = await pool.query(`SELECT * FROM orders WHERE id = $1`, [orderId]);
  if (existingRes.rows.length === 0) {
    const err = new Error('Pesanan tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const current = existingRes.rows[0];
  const nextStatus = payload.status !== undefined ? payload.status : current.status;
  let nextPaymentStatus =
    payload.payment_status !== undefined ? payload.payment_status : current.payment_status;

  if (payload.payment_status === undefined && payload.status !== undefined) {
    if (['CONFIRMED', 'SHIPPED', 'COMPLETED'].includes(nextStatus)) {
      nextPaymentStatus = 'Lunas';
    } else if (nextStatus === 'CANCELLED') {
      nextPaymentStatus = 'Dibatalkan';
    }
  }

  const updatedRes = await pool.query(
    `UPDATE orders
     SET courier = $1,
         shipping_cost = $2,
         tracking_number = $3,
         status = $4,
         payment_status = $5
     WHERE id = $6
     RETURNING *`,
    [
      payload.courier !== undefined ? payload.courier : current.courier,
      payload.shipping_cost !== undefined ? payload.shipping_cost : current.shipping_cost,
      payload.tracking_number !== undefined ? payload.tracking_number : current.tracking_number,
      nextStatus,
      nextPaymentStatus,
      orderId,
    ]
  );

  const [enriched] = await attachItemsToOrders([updatedRes.rows[0]]);
  return enriched;
};

const confirmOrderAndDeductStock = async (orderId) => {
  await ensureOrderDetailColumns();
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
    if (['CONFIRMED', 'SHIPPED', 'COMPLETED'].includes(order.status)) {
      const err = new Error('Pesanan ini sudah dikonfirmasi sebelumnya.');
      err.statusCode = 400;
      throw err;
    }

    if (order.status === 'CANCELLED') {
      const err = new Error('Pesanan yang dibatalkan tidak dapat dikonfirmasi.');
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

const getBatchDashboardData = async ({ batch = 'Semua Batch', sizes = null, colors = null } = {}) => {
  await ensureOrderDetailColumns();

  const [rowsRes, stockedVariantsRes] = await Promise.all([
    pool.query(
      `SELECT o.id AS order_id,
              o.order_code,
              o.customer_name,
              o.customer_phone,
              o.status AS order_status,
              o.payment_status,
              o.source,
              o.created_at,
              oi.quantity,
              oi.unit_price,
              (oi.quantity * oi.unit_price) AS total_price,
              pv.size,
              p.id AS product_id,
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
              COALESCE(NULLIF(TRIM(p.batch_name), ''), 'Batch 1') AS batch,
              COALESCE(NULLIF(TRIM(p.color), ''), 'Unknown') AS color
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE p.is_active = TRUE
         AND pv.stock > 0`
    ),
  ]);

  const allRows = rowsRes.rows.map((r) => ({
    ...r,
    quantity: Number(r.quantity) || 0,
    unit_price: Number(r.unit_price) || 0,
    total_price: Number(r.total_price) || 0,
    batch_num: extractBatchNum(r.batch),
    pickup_status: UNPICKED_STATUSES.has(r.order_status) ? 'Belum Diambil' : 'Diambil',
    is_unpicked: UNPICKED_STATUSES.has(r.order_status),
  }));

  const stockedVariants = stockedVariantsRes.rows
    .map((v) => ({
      batch: v.batch,
      size: String(v.size || '').trim().toUpperCase(),
      color: String(v.color || '').trim() || 'Unknown',
      stock: Number(v.stock) || 0,
    }))
    .filter((v) => v.size && v.color.toLowerCase() !== 'unknown');

  const batchesSorted = Array.from(new Set(allRows.map((r) => r.batch))).sort((a, b) => {
    const diff = extractBatchNum(a) - extractBatchNum(b);
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  const activeBatchesSet = new Set(batchesSorted);
  const relevantStocked = stockedVariants.filter((v) => activeBatchesSet.has(v.batch));

  const availableSizes = Array.from(
    new Set([
      ...allRows.map((r) => r.size),
      ...relevantStocked.map((v) => v.size),
    ].filter(Boolean))
  ).sort((a, b) => sizeOrderIndex(a) - sizeOrderIndex(b));

  const availableColors = Array.from(
    new Set([
      ...allRows.map((r) => r.color),
      ...relevantStocked.map((v) => v.color),
    ].filter(Boolean))
  ).sort();

  const sizeSet = Array.isArray(sizes) && sizes.length > 0 ? new Set(sizes) : null;
  const colorSet = Array.isArray(colors) && colors.length > 0 ? new Set(colors) : null;

  const sizeColorFiltered = allRows.filter(
    (r) => (!sizeSet || sizeSet.has(r.size)) && (!colorSet || colorSet.has(r.color))
  );

  const filtered =
    batch && batch !== 'Semua Batch'
      ? sizeColorFiltered.filter((r) => r.batch === batch)
      : sizeColorFiltered;

  const filteredStocked = relevantStocked.filter(
    (v) =>
      (!sizeSet || sizeSet.has(v.size)) &&
      (!colorSet || colorSet.has(v.color)) &&
      (!batch || batch === 'Semua Batch' || v.batch === batch)
  );

  const totalRevenue = filtered.reduce((sum, r) => sum + r.total_price, 0);
  const totalPcs = filtered.reduce((sum, r) => sum + r.quantity, 0);
  const uniqueCustomers = new Set(
    filtered.map((r) => String(r.customer_name || '').trim().toLowerCase()).filter(Boolean)
  ).size;
  const avgPrice = totalPcs > 0 ? Math.round(totalRevenue / totalPcs) : 0;

  let prevBatchName = null;
  let revenueDelta = null;
  let pcsDelta = null;
  if (batch && batch !== 'Semua Batch') {
    const idx = batchesSorted.indexOf(batch);
    if (idx > 0) {
      prevBatchName = batchesSorted[idx - 1];
      const prevRows = sizeColorFiltered.filter((r) => r.batch === prevBatchName);
      revenueDelta = totalRevenue - prevRows.reduce((sum, r) => sum + r.total_price, 0);
      pcsDelta = totalPcs - prevRows.reduce((sum, r) => sum + r.quantity, 0);
    }
  }

  // BQ 1.1 & 1.2: Ukuran & Pengambilan
  const sizeMap = new Map();
  for (const r of filtered) {
    const entry = sizeMap.get(r.size) || { size: r.size, quantity: 0, belum_diambil: 0 };
    entry.quantity += r.quantity;
    if (r.is_unpicked) entry.belum_diambil += r.quantity;
    sizeMap.set(r.size, entry);
  }

  const sizeDistribution = [...sizeMap.values()]
    .map((entry) => ({
      size: entry.size,
      quantity: entry.quantity,
      pct: totalPcs > 0 ? round1((entry.quantity / totalPcs) * 100) : 0,
      belum_diambil: entry.belum_diambil,
      pct_belum_diambil: entry.quantity > 0 ? round1((entry.belum_diambil / entry.quantity) * 100) : 0,
    }))
    .sort((a, b) => sizeOrderIndex(a.size) - sizeOrderIndex(b.size));

  // BQ 2.1: Warna
  const colorMap = new Map();
  for (const r of filtered) {
    colorMap.set(r.color, (colorMap.get(r.color) || 0) + r.quantity);
  }
  const colorDistribution = [...colorMap.entries()]
    .map(([color, quantity]) => ({
      color,
      quantity,
      pct: totalPcs > 0 ? round1((quantity / totalPcs) * 100) : 0,
    }))
    .sort((a, b) => b.quantity - a.quantity);

  // BQ 2.2: Kombinasi ukuran & warna (sertakan juga varian berstok > 0 yang terjual 0 pcs)
  const comboMap = new Map();
  for (const v of filteredStocked) {
    const key = `${v.size}|||${v.color}`;
    if (!comboMap.has(key)) comboMap.set(key, 0);
  }
  for (const r of filtered) {
    if (String(r.color).toLowerCase() === 'unknown') continue;
    const key = `${r.size}|||${r.color}`;
    comboMap.set(key, (comboMap.get(key) || 0) + r.quantity);
  }

  const combinations = [...comboMap.entries()]
    .map(([key, quantity]) => {
      const [size, color] = key.split('|||');
      return {
        size,
        color,
        quantity,
        pct: totalPcs > 0 ? round1((quantity / totalPcs) * 100) : 0,
      };
    })
    .sort((a, b) => a.quantity - b.quantity || sizeOrderIndex(a.size) - sizeOrderIndex(b.size));

  const minComboQty = combinations.length > 0 ? combinations[0].quantity : null;
  const maxComboQty =
    combinations.length > 0 ? combinations[combinations.length - 1].quantity : null;
  const hasEnoughComboVariation =
    combinations.length >= 2 && minComboQty !== null && minComboQty < maxComboQty;
  const lowestCombos = hasEnoughComboVariation
    ? combinations.filter((c) => c.quantity === minComboQty).slice(0, 5)
    : [];

  // Tren antar batch
  const batchMap = new Map();
  for (const r of sizeColorFiltered) {
    const entry = batchMap.get(r.batch) || {
      batch: r.batch,
      batch_num: r.batch_num,
      total_pcs: 0,
      total_revenue: 0,
      buyers: new Set(),
    };
    entry.total_pcs += r.quantity;
    entry.total_revenue += r.total_price;
    if (r.customer_name) entry.buyers.add(String(r.customer_name).trim().toLowerCase());
    batchMap.set(r.batch, entry);
  }

  const batchSummary = [...batchMap.values()]
    .sort((a, b) => a.batch_num - b.batch_num || a.batch.localeCompare(b.batch))
    .map(({ batch: bName, total_pcs, total_revenue, buyers }) => ({
      batch: bName,
      total_pcs,
      total_revenue,
      unique_buyers: buyers.size,
    }));

  return {
    selected_batch: batch,
    batches: batchesSorted,
    available_sizes: availableSizes,
    available_colors: availableColors,
    kpis: {
      total_revenue: totalRevenue,
      total_pcs: totalPcs,
      unique_customers: uniqueCustomers,
      avg_price: avgPrice,
      prev_batch: prevBatchName,
      revenue_delta: revenueDelta,
      pcs_delta: pcsDelta,
    },
    size_distribution: sizeDistribution,
    color_distribution: colorDistribution,
    combinations,
    has_enough_combo_variation: hasEnoughComboVariation,
    lowest_combos: lowestCombos,
    batch_summary: batchSummary,
    transactions: filtered,
  };
};

module.exports = {
  createPendingOrder,
  getAllOrders,
  getOrdersByCodes,
  updateOrder,
  confirmOrderAndDeductStock,
  getBatchDashboardData,
};
