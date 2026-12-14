const express = require('express');
const orderController = require('../../controllers/order.controller');
const { verifyAdminToken } = require('../../middlewares/auth.middleware');
const validate = require('../../middlewares/validate.middleware');
const { createOrderSchema, updateOrderSchema } = require('../../validators/order.validator');

const router = express.Router();

router.post('/', validate(createOrderSchema), orderController.store);
router.get('/lookup', orderController.lookup);
router.get('/dashboard', verifyAdminToken, orderController.dashboard);
router.get('/', verifyAdminToken, orderController.index);
router.patch('/:id', verifyAdminToken, validate(updateOrderSchema), orderController.update);
router.patch('/:id/confirm', verifyAdminToken, orderController.confirm);

module.exports = router;
