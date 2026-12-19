const pool = require('../config/database');
const dsService = require('./ds.service');

const BEST_SELLERS_SETTING_KEY = 'best_sellers_config';
let storeSettingsReady = false;

const ensureStoreSettingsTable = async () => {
  if (storeSettingsReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS store_settings (
      key VARCHAR(100) PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  storeSettingsReady = true;
};

const readBestSellersConfig = async () => {
  await ensureStoreSettingsTable();
  const res = await pool.query(
    'SELECT value FROM store_settings WHERE key = $1',
    [BEST_SELLERS_SETTING_KEY]
  );
  const raw = res.rows[0]?.value || {};
  const mode = raw.mode === 'manual' ? 'manual' : 'auto';
  const productIds = Array.isArray(raw.product_ids)
    ? Array.from(
        new Set(
          raw.product_ids
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0)
        )
      ).slice(0, 3)
    : [];
  return { mode, product_ids: productIds };
};

const fallbackBestSellersRanking = (rows, activeProducts, limit = 3) => {
  const now = new Date();
  const currentMonth = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.BUSINESS_TIMEZONE || 'Asia/Makassar',
  })
    .format(now)
    .slice(0, 7);

  const monthStats = new Map();
  const allStats = new Map();

  for (const r of rows) {
    const pid = Number(r.product_id);
    const qty = Number(r.quantity) || 0;
    const rev = Number(r.total_price) || 0;
    if (!pid || qty <= 0) continue;

    const prevAll = allStats.get(pid) || { qty: 0, rev: 0 };
    allStats.set(pid, { qty: prevAll.qty + qty, rev: prevAll.rev + rev });

    const rowMonth = r.created_at
      ? new Intl.DateTimeFormat('en-CA', {
          timeZone: process.env.BUSINESS_TIMEZONE || 'Asia/Makassar',
        })
          .format(new Date(r.created_at))
          .slice(0, 7)
      : '';
    if (rowMonth === currentMonth) {
      const prevM = monthStats.get(pid) || { qty: 0, rev: 0 };
      monthStats.set(pid, { qty: prevM.qty + qty, rev: prevM.rev + rev });
    }
  }

  const ranked = activeProducts
    .map((p) => {
      const pid = Number(p.id);
      const cm = monthStats.get(pid) || { qty: 0, rev: 0 };
      const all = allStats.get(pid) || { qty: 0, rev: 0 };
      return {
        product_id: pid,
        product_name: p.name,
        current_month_qty: cm.qty,
        current_month_revenue: cm.rev,
        total_qty: all.qty,
        total_revenue: all.rev,
        stock_total: p.stock_total,
      };
    })
    .sort(
      (a, b) =>
        b.current_month_qty - a.current_month_qty ||
        b.current_month_revenue - a.current_month_revenue ||
        b.total_qty - a.total_qty ||
        b.total_revenue - a.total_revenue ||
        (b.stock_total > 0 ? 1 : 0) - (a.stock_total > 0 ? 1 : 0) ||
        a.product_id - b.product_id
    );

  const sourceScope = ranked.some((x) => x.current_month_qty > 0)
    ? 'current_month'
    : ranked.some((x) => x.total_qty > 0)
      ? 'all_time'
      : 'catalog_fallback';

  return {
    month_key: currentMonth,
    month_label: currentMonth,
    source_scope: sourceScope,
    top_product_ids: ranked.slice(0, limit).map((x) => x.product_id),
    ranked_products: ranked,
  };
};

const attachVariantsToProducts = async (products) => {
  if (products.length === 0) return [];

  const productIds = products.map((p) => p.id);
  const variantsRes = await pool.query(
    `SELECT id, product_id, size, stock
     FROM product_variants
     WHERE product_id = ANY($1::int[])
     ORDER BY id ASC`,
    [productIds]
  );

  const variantMap = {};
  for (const v of variantsRes.rows) {
    if (!variantMap[v.product_id]) {
      variantMap[v.product_id] = [];
    }
    variantMap[v.product_id].push({
      id: v.id,
      size: v.size,
      stock: v.stock,
    });
  }

  return products.map((p) => ({
    ...p,
    variants: variantMap[p.id] || [],
  }));
};

const getAllProducts = async (includeInactive = false) => {
  const queryText = includeInactive
    ? 'SELECT * FROM products ORDER BY created_at DESC, id DESC'
    : 'SELECT * FROM products WHERE is_active = TRUE ORDER BY created_at DESC, id DESC';

  const res = await pool.query(queryText);
  return attachVariantsToProducts(res.rows);
};

const getProductById = async (id) => {
  const res = await pool.query('SELECT * FROM products WHERE id = $1', [id]);
  if (res.rows.length === 0) return null;

  const [enriched] = await attachVariantsToProducts([res.rows[0]]);
  return enriched;
};

const createProduct = async (payload) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const prodRes = await client.query(
      `INSERT INTO products (
        name, batch_name, description, price, original_image_url, mockup_image_url, is_active,
        category, color, material, fit, back_image_url
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *`,
      [
        payload.name,
        payload.batch_name,
        payload.description || null,
        payload.price,
        payload.original_image_url || null,
        payload.mockup_image_url || null,
        payload.is_active !== undefined ? payload.is_active : true,
        payload.category || null,
        payload.color || null,
        payload.material || null,
        payload.fit || null,
        payload.back_image_url || null,
      ]
    );

    const product = prodRes.rows[0];
    const insertedVariants = [];

    for (const v of payload.variants) {
      const varRes = await client.query(
        `INSERT INTO product_variants (product_id, size, stock)
         VALUES ($1, $2, $3)
         RETURNING id, size, stock`,
        [product.id, v.size, v.stock]
      );
      insertedVariants.push(varRes.rows[0]);
    }

    await client.query('COMMIT');

    return {
      ...product,
      variants: insertedVariants,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const updateProduct = async (id, payload) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query('SELECT * FROM products WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    const current = existingRes.rows[0];
    await client.query(
      `UPDATE products
       SET name = $1,
           batch_name = $2,
           description = $3,
           price = $4,
           original_image_url = $5,
           mockup_image_url = $6,
           is_active = $7,
           category = $8,
           color = $9,
           material = $10,
           fit = $11,
           back_image_url = $12
       WHERE id = $13`,
      [
        payload.name !== undefined ? payload.name : current.name,
        payload.batch_name !== undefined ? payload.batch_name : current.batch_name,
        payload.description !== undefined ? payload.description : current.description,
        payload.price !== undefined ? payload.price : current.price,
        payload.original_image_url !== undefined ? payload.original_image_url : current.original_image_url,
        payload.mockup_image_url !== undefined ? payload.mockup_image_url : current.mockup_image_url,
        payload.is_active !== undefined ? payload.is_active : current.is_active,
        ...['category', 'color', 'material', 'fit', 'back_image_url'].map((key) =>
          payload[key] !== undefined ? payload[key] : current[key]
        ),
        id,
      ]
    );

    if (Array.isArray(payload.variants)) {
      for (const v of payload.variants) {
        await client.query(
          `INSERT INTO product_variants (product_id, size, stock)
           VALUES ($1, $2, $3)
           ON CONFLICT (product_id, size)
           DO UPDATE SET stock = EXCLUDED.stock`,
          [id, v.size, v.stock]
        );
      }
    }

    await client.query('COMMIT');
    return getProductById(id);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const deleteProduct = async (id) => {
  const res = await pool.query('DELETE FROM products WHERE id = $1 RETURNING id', [id]);
  return res.rows.length > 0;
};

const getBestSellers = async () => {
  const [config, activeProducts, salesRes] = await Promise.all([
    readBestSellersConfig(),
    getAllProducts(false),
    pool.query(
      `SELECT p.id AS product_id,
              o.status AS order_status,
              o.created_at,
              oi.quantity,
              oi.unit_price,
              (oi.quantity * oi.unit_price) AS total_price
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN product_variants pv ON pv.id = oi.product_variant_id
       JOIN products p ON p.id = pv.product_id
       WHERE o.status <> 'CANCELLED'
         AND p.is_active = TRUE`
    ),
  ]);

  const productById = new Map(activeProducts.map((p) => [Number(p.id), p]));
  const productSummaryInput = activeProducts.map((p) => ({
    id: Number(p.id),
    name: p.name,
    stock_total: (p.variants || []).reduce((sum, v) => sum + (Number(v.stock) || 0), 0),
  }));

  const saleRows = salesRes.rows.map((r) => ({
    product_id: Number(r.product_id),
    order_status: r.order_status,
    created_at: r.created_at ? new Date(r.created_at).toISOString() : '',
    quantity: Number(r.quantity) || 0,
    unit_price: Number(r.unit_price) || 0,
    total_price: Number(r.total_price) || 0,
  }));

  let autoResult;
  try {
    autoResult = await dsService.computeBestSellers({
      rows: saleRows,
      products: productSummaryInput,
      limit: 3,
    });
  } catch (err) {
    console.warn('[BestSellers DS Fallback]:', err.message);
    autoResult = fallbackBestSellersRanking(saleRows, productSummaryInput, 3);
  }

  let selectedIds = [];
  if (config.mode === 'manual') {
    selectedIds = config.product_ids.filter((id) => productById.has(id)).slice(0, 3);
  }
  if (selectedIds.length === 0) {
    selectedIds = (autoResult.top_product_ids || [])
      .filter((id) => productById.has(Number(id)))
      .slice(0, 3);
  }

  const displayedProducts = selectedIds
    .map((id) => productById.get(Number(id)))
    .filter(Boolean);

  return {
    mode: config.mode,
    manual_product_ids: config.product_ids.filter((id) => productById.has(id)),
    auto_source: autoResult.source_scope || 'catalog_fallback',
    month_label: autoResult.month_label || '',
    products: displayedProducts,
    auto_ranking: autoResult.ranked_products || [],
  };
};

const updateBestSellersConfig = async ({ mode = 'auto', product_ids = [] }) => {
  await ensureStoreSettingsTable();
  const normalizedMode = mode === 'manual' ? 'manual' : 'auto';
  const normalizedIds = Array.from(
    new Set(
      (Array.isArray(product_ids) ? product_ids : [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  ).slice(0, 3);

  if (normalizedMode === 'manual' && normalizedIds.length === 0) {
    const err = new Error('Pilih minimal 1 produk untuk mode manual.');
    err.statusCode = 400;
    throw err;
  }

  const payload = {
    mode: normalizedMode,
    product_ids: normalizedIds,
  };

  await pool.query(
    `INSERT INTO store_settings (key, value, updated_at)
     VALUES ($1, $2::jsonb, CURRENT_TIMESTAMP)
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
    [BEST_SELLERS_SETTING_KEY, JSON.stringify(payload)]
  );

  return getBestSellers();
};

module.exports = {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getBestSellers,
  updateBestSellersConfig,
};
