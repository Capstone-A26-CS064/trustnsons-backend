const express = require('express');
const aiController = require('../../controllers/ai.controller');
const { verifyAdminToken } = require('../../middlewares/auth.middleware');
const validate = require('../../middlewares/validate.middleware');
const { generateContentSchema } = require('../../validators/ai.validator');

const router = express.Router();

router.post('/generate', verifyAdminToken, validate(generateContentSchema), aiController.generate);
router.get('/logs', verifyAdminToken, aiController.logs);

module.exports = router;
