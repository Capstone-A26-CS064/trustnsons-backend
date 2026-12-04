const express = require('express');
const orderController = require('../../controllers/order.controller');
const { verifyAdminToken } = require('../../middlewares/auth.middleware');
const validate = require('../../middlewares/validate.middleware');
const { createOrderSchema } = require('../../validators/order.validator');

const router = express.Router();

router.post('/', validate(createOrderSchema), orderController.store);
router.get('/', verifyAdminToken, orderController.index);
router.patch('/:id/confirm', verifyAdminToken, orderController.confirm);

module.exports = router;
