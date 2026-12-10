const express = require('express');
const productController = require('../../controllers/product.controller');
const { verifyAdminToken } = require('../../middlewares/auth.middleware');
const validate = require('../../middlewares/validate.middleware');
const { createProductSchema, updateProductSchema } = require('../../validators/product.validator');

const router = express.Router();

const adminForInactive = (req, res, next) =>
  req.query.includeInactive === 'true' ? verifyAdminToken(req, res, next) : next();

router.get('/', adminForInactive, productController.index);
router.get('/:id', productController.show);

router.post('/', verifyAdminToken, validate(createProductSchema), productController.store);
router.put('/:id', verifyAdminToken, validate(updateProductSchema), productController.update);
router.delete('/:id', verifyAdminToken, productController.destroy);

module.exports = router;
