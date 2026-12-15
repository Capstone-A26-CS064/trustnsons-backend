const express = require('express');
const aiController = require('../../controllers/ai.controller');
const { verifyAdminToken } = require('../../middlewares/auth.middleware');
const validate = require('../../middlewares/validate.middleware');
const { uploadMockupImages } = require('../../middlewares/upload.middleware');
const {
  generateContentSchema,
  sizeRecommendationSchema,
  salesSummarySchema,
  applyMockupSchema,z
} = require('../../validators/ai.validator');

const router = express.Router();

// Publik (lewat backend Express)
router.post(
  '/size-recommendation',
  validate(sizeRecommendationSchema),
  aiController.sizeRecommendation
);
router.get('/providers', aiController.providers);
router.get('/files/:filename', aiController.getFile);

// Khusus Admin (JWT)
router.post(
  '/mockups',
  verifyAdminToken,
  uploadMockupImages,
  aiController.mockups
);
router.post(
  '/sales-summary',
  verifyAdminToken,
  validate(salesSummarySchema),
  aiController.salesSummary
);
router.post(
  '/generate',
  verifyAdminToken,
  validate(generateContentSchema),
  aiController.generate
);
router.get('/logs', verifyAdminToken, aiController.logs);

router.post(
  '/apply-mockup',
  verifyAdminToken,
  validate(applyMockupSchema),
  aiController.applyMockup
);

module.exports = router;