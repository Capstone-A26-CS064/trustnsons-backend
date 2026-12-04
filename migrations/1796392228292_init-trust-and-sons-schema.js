exports.up = (pgm) => {
  pgm.createTable('admins', {
    id: 'id',
    username: { type: 'varchar(50)', notNull: true, unique: true },
    password_hash: { type: 'text', notNull: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('current_timestamp') },
  });

  pgm.createTable('products', {
    id: 'id',
    name: { type: 'varchar(150)', notNull: true },
    batch_name: { type: 'varchar(100)', notNull: true },
    description: { type: 'text' },
    price: { type: 'integer', notNull: true },
    original_image_url: { type: 'text' },
    mockup_image_url: { type: 'text' },
    is_active: { type: 'boolean', notNull: true, default: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('current_timestamp') },
  });

  pgm.createTable('product_variants', {
    id: 'id',
    product_id: {
      type: 'integer',
      notNull: true,
      references: '"products"',
      onDelete: 'CASCADE',
    },
    size: { type: 'varchar(10)', notNull: true },
    stock: { type: 'integer', notNull: true, default: 0 },
  });
  pgm.addConstraint('product_variants', 'check_stock_non_negative', {
    check: 'stock >= 0',
  });
  pgm.addConstraint('product_variants', 'unique_product_size', {
    unique: ['product_id', 'size'],
  });

  pgm.createTable('orders', {
    id: 'id',
    order_code: { type: 'varchar(50)', notNull: true, unique: true },
    customer_name: { type: 'varchar(120)', notNull: true },
    customer_phone: { type: 'varchar(25)', notNull: true },
    shipping_address: { type: 'text', notNull: true },
    total_amount: { type: 'integer', notNull: true },
    status: { type: 'varchar(20)', notNull: true, default: 'PENDING' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('current_timestamp') },
    confirmed_at: { type: 'timestamp' },
  });

  pgm.createTable('order_items', {
    id: 'id',
    order_id: {
      type: 'integer',
      notNull: true,
      references: '"orders"',
      onDelete: 'CASCADE',
    },
    product_variant_id: {
      type: 'integer',
      notNull: true,
      references: '"product_variants"',
      onDelete: 'RESTRICT',
    },
    quantity: { type: 'integer', notNull: true },
    unit_price: { type: 'integer', notNull: true },
  });
  pgm.addConstraint('order_items', 'check_quantity_positive', {
    check: 'quantity > 0',
  });

  pgm.createTable('ai_logs', {
    id: 'id',
    feature_type: { type: 'varchar(30)', notNull: true },
    input_payload: { type: 'jsonb', notNull: true },
    output_payload: { type: 'jsonb', notNull: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('current_timestamp') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('ai_logs');
  pgm.dropTable('order_items');
  pgm.dropTable('orders');
  pgm.dropTable('product_variants');
  pgm.dropTable('products');
  pgm.dropTable('admins');
};
