const express = require('express');
const { validate, requireInternalKey } = require('../middleware/validate');
const paymentController = require('../controllers/paymentController');

const router = express.Router();

router.get('/health', paymentController.health);
router.post('/internal/create', requireInternalKey, validate(paymentController.createSchema), paymentController.create);
router.get('/internal/:id', requireInternalKey, validate(paymentController.paymentIdSchema), paymentController.getById);
router.post('/internal/simulate/:orderId', requireInternalKey, validate(paymentController.orderIdSchema), paymentController.simulateSuccess);

module.exports = router;
