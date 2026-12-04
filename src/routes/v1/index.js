const express = require('express');
const { successResponse } = require('../../utils/response');

const router = express.Router();

router.get('/health', (req, res) => {
  successResponse(res, 200, 'Trust & Sons Backend API v1 aktif', {
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
