const Stripe = require('stripe');
const prisma = require('../lib/prisma');
const { serviceRequest } = require('../lib/serviceClient');
const { AppError } = require('../lib/errors');
const { isStripeConfigured, isWebhookSecretConfigured } = require('../lib/stripeConfig');

// Only build a Stripe client when a real key is set; otherwise payments run in
// simulated mode (see lib/stripeConfig.js).
const stripe = isStripeConfigured() ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
if (!stripe) console.warn('[payment-service] STRIPE_SECRET_KEY not set: simulated payments mode');

// No trailing slash, or "/api/…" paths become "//api/…" and 404.
const ORDER_SERVICE_URL = (process.env.ORDER_SERVICE_URL || 'http://localhost:4005').trim().replace(/\/+$/, '');
const ORDER_INTERNAL_KEY = process.env.ORDER_INTERNAL_KEY || 'change-me-order-internal';

async function createPaymentIntent({ orderId, amount, currency = 'usd' }) {
  const existing = await prisma.payment.findUnique({ where: { orderId } });
  if (existing) {
    throw new AppError('Payment already exists for order', 409, 'PAYMENT_EXISTS');
  }

  const payment = await prisma.payment.create({
    data: { orderId, amount, currency, status: 'PENDING' },
  });

  let clientSecret = null;
  let stripePaymentId = null;

  if (stripe) {
    let intent;
    try {
      intent = await stripe.paymentIntents.create({
        amount: Math.round(Number(amount) * 100),
        currency,
        metadata: { orderId, paymentId: payment.id },
      });
    } catch (err) {
      // Drop the half-created row so the order can be checked out again
      // (otherwise every retry hits PAYMENT_EXISTS), and report a provider
      // error instead of a bare 500.
      await prisma.payment.delete({ where: { id: payment.id } }).catch(() => {});
      console.error('[payment-service] Stripe paymentIntents.create failed:', err.message);
      throw new AppError('Payment provider rejected the request', 502, 'PAYMENT_PROVIDER_ERROR');
    }
    clientSecret = intent.client_secret;
    stripePaymentId = intent.id;

    await prisma.payment.update({
      where: { id: payment.id },
      data: { stripePaymentId, status: 'PROCESSING' },
    });
  } else {
    clientSecret = `dev_secret_${payment.id}`;
    stripePaymentId = `dev_pi_${payment.id}`;
    await prisma.payment.update({
      where: { id: payment.id },
      data: { stripePaymentId, status: 'PROCESSING' },
    });
  }

  return { paymentId: payment.id, clientSecret, stripePaymentId };
}

async function getPayment(paymentId) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) {
    throw new AppError('Payment not found', 404, 'NOT_FOUND');
  }
  return payment;
}

async function handleStripeWebhook(rawBody, signature) {
  let event;

  // With real Stripe, only signed events are trusted: an unsigned
  // "payment_intent.succeeded" would otherwise mark any order as paid.
  // Unsigned JSON is accepted only in simulated mode, for local testing.
  if (stripe) {
    if (!isWebhookSecretConfigured()) {
      throw new AppError('Webhook signing secret is not configured', 500, 'WEBHOOK_NOT_CONFIGURED');
    }
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
    } catch {
      throw new AppError('Invalid webhook signature', 400, 'INVALID_SIGNATURE');
    }
  } else {
    try {
      event = JSON.parse(rawBody.toString());
    } catch {
      throw new AppError('Webhook body is not valid JSON', 400, 'INVALID_JSON');
    }
  }

  const paymentIntent = event.data?.object;
  const orderId = paymentIntent?.metadata?.orderId;

  if (!orderId) {
    return { received: true, skipped: true };
  }

  const payment = await prisma.payment.findUnique({ where: { orderId } });
  if (!payment) {
    return { received: true, skipped: true };
  }

  await prisma.paymentEvent.create({
    data: {
      paymentId: payment.id,
      eventType: event.type,
      payload: event,
    },
  });

  let status = payment.status;
  if (event.type === 'payment_intent.succeeded') {
    status = 'SUCCEEDED';
  } else if (event.type === 'payment_intent.payment_failed') {
    status = 'FAILED';
  }

  await prisma.payment.update({
    where: { id: payment.id },
    data: { status },
  });

  if (status === 'SUCCEEDED' || status === 'FAILED') {
    await serviceRequest(`${ORDER_SERVICE_URL}/api/orders/internal/${orderId}/payment-status`, {
      method: 'PATCH',
      headers: { 'X-Internal-Key': ORDER_INTERNAL_KEY },
      body: { status: status === 'SUCCEEDED' ? 'PAID' : 'FAILED', paymentId: payment.id },
    });
  }

  return { received: true, status };
}

async function simulatePaymentSuccess(orderId) {
  const payment = await prisma.payment.findUnique({ where: { orderId } });
  if (!payment) {
    throw new AppError('Payment not found', 404, 'NOT_FOUND');
  }

  await prisma.payment.update({
    where: { id: payment.id },
    data: { status: 'SUCCEEDED' },
  });

  await serviceRequest(`${ORDER_SERVICE_URL}/api/orders/internal/${orderId}/payment-status`, {
    method: 'PATCH',
    headers: { 'X-Internal-Key': ORDER_INTERNAL_KEY },
    body: { status: 'PAID', paymentId: payment.id },
  });

  return payment;
}

module.exports = {
  createPaymentIntent,
  getPayment,
  handleStripeWebhook,
  simulatePaymentSuccess,
};
