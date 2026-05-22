const { z } = require('zod');
const paymentService = require('../services/paymentService');

const createSchema = z.object({
  body: z.object({
    orderId: z.string().uuid(),
    amount: z.number().positive(),
    currency: z.string().optional().default('usd'),
  }),
});

const paymentIdSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
});

const orderIdSchema = z.object({
  params: z.object({ orderId: z.string().uuid() }),
});

async function create(req, res, next) {
  try {
    const result = await paymentService.createPaymentIntent(req.validated.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const payment = await paymentService.getPayment(req.validated.params.id);
    res.json({ success: true, data: payment });
  } catch (err) {
    next(err);
  }
}

async function stripeWebhook(req, res, next) {
  try {
    const signature = req.headers['stripe-signature'];
    const result = await paymentService.handleStripeWebhook(req.body, signature);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function simulateSuccess(req, res, next) {
  try {
    const payment = await paymentService.simulatePaymentSuccess(req.validated.params.orderId);
    res.json({ success: true, data: payment });
  } catch (err) {
    next(err);
  }
}

async function health(_req, res) {
  res.json({ success: true, service: 'payment-service', status: 'ok' });
}

module.exports = {
  createSchema,
  paymentIdSchema,
  orderIdSchema,
  create,
  getById,
  stripeWebhook,
  simulateSuccess,
  health,
};
