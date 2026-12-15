exports.up = (pgm) => {
  pgm.addColumns('order_items', {
    color: { type: 'varchar(50)' },
  }, { ifNotExists: true });

  // Lengkapi warna produk awal yang sebelumnya null saat seed
  pgm.sql(`
    UPDATE products
    SET color = CASE
      WHEN LOWER(name) LIKE '%fortis%' THEN 'Hitam'
      WHEN LOWER(name) LIKE '%heritage%' THEN 'Hitam'
      WHEN LOWER(name) LIKE '%#white%' OR LOWER(name) LIKE '%putih%' THEN 'Putih'
      WHEN LOWER(name) LIKE '%#black%' OR LOWER(name) LIKE '%hitam%' THEN 'Hitam'
      WHEN LOWER(name) LIKE '%#navy%' OR LOWER(name) LIKE '%navy%' THEN 'Navy'
      ELSE color
    END
    WHERE color IS NULL OR TRIM(color) = '';
  `);

  // Sinkronkan warna order_items yang sudah masuk dari warna produknya
  pgm.sql(`
    UPDATE order_items oi
    SET color = p.color
    FROM product_variants pv
    JOIN products p ON p.id = pv.product_id
    WHERE pv.id = oi.product_variant_id
      AND (oi.color IS NULL OR TRIM(oi.color) = '')
      AND p.color IS NOT NULL
      AND TRIM(p.color) <> '';
  `);
};

exports.down = (pgm) => {
  pgm.dropColumns('order_items', ['color']);
};
