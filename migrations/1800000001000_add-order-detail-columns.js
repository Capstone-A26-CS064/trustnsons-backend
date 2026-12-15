exports.up = (pgm) => {
  // ifNotExists: kolom mungkin sudah dibuat oleh migration sebelumnya
  pgm.addColumns('orders', {
    source: { type: 'varchar(30)', notNull: true, default: 'Website' },
    payment_method: { type: 'varchar(50)', notNull: true, default: 'Transfer Bank' },
    payment_status: { type: 'varchar(30)', notNull: true, default: 'Menunggu' },
    courier: { type: 'varchar(80)' },
    shipping_cost: { type: 'integer' },
    tracking_number: { type: 'varchar(100)' },
    notes: { type: 'text' },
    maps_url: { type: 'text' },
    customer_user_id: { type: 'varchar(120)' },
  }, { ifNotExists: true });
};

exports.down = (pgm) => {
  pgm.dropColumns('orders', [
    'source',
    'payment_method',
    'payment_status',
    'courier',
    'shipping_cost',
    'tracking_number',
    'notes',
    'maps_url',
    'customer_user_id',
  ]);
};
