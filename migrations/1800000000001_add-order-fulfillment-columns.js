exports.up = (pgm) => {
  pgm.addColumns('orders', {
    source: { type: 'varchar(30)', notNull: true, default: 'Website' },
    payment_method: { type: 'varchar(50)' },
    courier: { type: 'varchar(50)' },
    tracking_number: { type: 'varchar(100)' },
    shipping_cost: { type: 'integer' },
    notes: { type: 'text' },
    maps_url: { type: 'text' },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns('orders', [
    'source',
    'payment_method',
    'courier',
    'tracking_number',
    'shipping_cost',
    'notes',
    'maps_url',
  ]);
};
