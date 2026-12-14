const pool = require('../config/database');

let ensureProductColorPromise = null;
const ensureSeededProductColors = async () => {
  if (!ensureProductColorPromise) {
    ensureProductColorPromise = pool
      .query(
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
      )
      .catch(() => {
        ensureProductColorPromise = null;
      });
  }
  return ensureProductColorPromise;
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
  await ensureSeededProductColors();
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

module.exports = {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
