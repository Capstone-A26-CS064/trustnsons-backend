require('dotenv').config();
const pool = require('../src/config/database');
const productService = require('../src/services/product.service');

// Data awal dari mockData.js frontend. Sesuaikan stok dan warna di halaman admin.
const PRODUCTS = [
  {
    "name": "TNS Fortis",
    "category": "Longsleeve",
    "color": "Hitam",
    "price": 185000,
    "material": "Cotton Combed 20s Heavyweight",
    "fit": "Boxy / Relaxed Fit",
    "description": "Longsleeve hitam Trust & Sons seri Fortis dengan aksen garis minimalis di bagian depan dan grafis statement di punggung. Nyaman dipakai harian maupun layering.",
    "front": "/images/products/fortis-front.png",
    "back": "/images/products/fortis-back.png",
    "variants": {
      "S": 5,
      "M": 5,
      "L": 5,
      "XL": 5
    }
  },
  {
    "name": "TNS Essence #White",
    "category": "Workshirt",
    "color": "Putih",
    "price": 250000,
    "material": "American Drill Premium",
    "fit": "Boxy Workshirt Fit",
    "description": "Workshirt putih bersih seri Essence dengan dua saku dada berpenutup, detail logo Trust & Sons di depan, dan grafis tipografi kontras di bagian belakang. Stok terbatas, tersisa ukuran S.",
    "front": "/images/products/essence-white-front.png",
    "back": "/images/products/essence-white-back.png",
    "variants": {
      "S": 1,
      "M": 0,
      "L": 0,
      "XL": 0
    }
  },
  {
    "name": "TNS Essence #Black",
    "category": "Workshirt",
    "color": "Hitam",
    "price": 250000,
    "material": "American Drill Premium",
    "fit": "Boxy Workshirt Fit",
    "description": "Workshirt hitam seri Essence dengan siluet boxy khas Trust & Sons, dilengkapi dua saku dada fungsional dan grafis punggung berkarakter kuat.",
    "front": "/images/products/essence-black-front.png",
    "back": "/images/products/essence-black-back.png",
    "variants": {
      "S": 0,
      "M": 0,
      "L": 0,
      "XL": 0
    }
  },
  {
    "name": "TNS Heritage",
    "category": "Workshirt",
    "color": "Hitam",
    "price": 220000,
    "material": "Japan Drill",
    "fit": "Relaxed Workshirt Fit",
    "description": "Workshirt seri Heritage dengan detail garis aksen klasik dan identitas Trust & Sons pada bagian depan dan belakang. Tersedia dalam rentang ukuran M–XL.",
    "front": "/images/products/heritage-front.png",
    "back": "/images/products/heritage-back.png",
    "variants": {
      "M": 0,
      "L": 0,
      "XL": 0
    }
  },
  {
    "name": "TNS Legacy #Black",
    "category": "Workshirt",
    "color": "Hitam",
    "price": 200000,
    "material": "Cotton Drill",
    "fit": "Regular Boxy Fit",
    "description": "Workshirt warna hitam seri Legacy dengan potongan rapi, dua saku dada, serta detail branding Trust & Sons yang tegas namun tetap clean.",
    "front": "/images/products/legacy-black-front.png",
    "back": "/images/products/legacy-black-back.png",
    "variants": {
      "S": 0,
      "M": 0,
      "L": 0,
      "XL": 0
    }
  },
  {
    "name": "TNS Legacy #Navy",
    "category": "Workshirt",
    "color": "Navy",
    "price": 200000,
    "material": "Cotton Drill",
    "fit": "Regular Boxy Fit",
    "description": "Workshirt biru navy seri Legacy dengan karakter warna dalam yang mudah dipadukan untuk gaya kasual maupun streetwear harian.",
    "front": "/images/products/legacy-navy-front.png",
    "back": "/images/products/legacy-navy-back.png",
    "variants": {
      "S": 0,
      "M": 0,
      "L": 0,
      "XL": 0
    }
  }
];

async function seed() {
  try {
    for (const { front, back, variants, ...product } of PRODUCTS) {
      const found = await pool.query('SELECT 1 FROM products WHERE name = $1', [product.name]);
      if (found.rows.length > 0) continue;

      await productService.createProduct({
        ...product,
        batch_name: 'Batch 1',
        original_image_url: front,
        back_image_url: back,
        variants: Object.entries(variants).map(([size, stock]) => ({ size, stock })),
      });
      console.log('Ditambahkan:', product.name);
    }
  } catch (error) {
    console.error('Gagal mengisi produk:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
