require('dotenv').config();
const express = require('express');
const cors = require('cors');
const paymentRoutes = require('./routes/paymentRoutes');
const paymentController = require('./controllers/paymentController');
const { health } = require('./lib/health');
const { errorHandler, notFoundHandler } = require('./lib/errors');

const app = express();

app.use(cors());

app.post('/webhooks/stripe', express.raw({ type: 'application/json' }), paymentController.stripeWebhook);

app.use(express.json());

app.get('/', (_req, res) => {
  res.json({ success: true, service: 'payment-service' });
});

// /health is what monitors probe; /api/payments/health is kept for existing callers.
app.get(['/health', '/api/payments/health'], health);

app.use('/api/payments', paymentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
