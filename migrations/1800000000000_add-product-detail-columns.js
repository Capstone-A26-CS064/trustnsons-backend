exports.up = (pgm) => {
  pgm.addColumns('products', {
    category: { type: 'varchar(50)' },
    color: { type: 'varchar(50)' },
    material: { type: 'varchar(150)' },
    fit: { type: 'varchar(100)' },
    back_image_url: { type: 'text' },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns('products', ['category', 'color', 'material', 'fit', 'back_image_url']);
};
