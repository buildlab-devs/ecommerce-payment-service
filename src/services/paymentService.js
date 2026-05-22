const Stripe = require('stripe');
const prisma = require('../lib/prisma');
const { serviceRequest } = require('../lib/serviceClient');
const { AppError } = require('../lib/errors');

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder');

const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://localhost:4005';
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

  if (process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_SECRET_KEY.includes('placeholder')) {
    const intent = await stripe.paymentIntents.create({
      amount: Math.round(Number(amount) * 100),
      currency,
      metadata: { orderId, paymentId: payment.id },
    });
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

  if (process.env.STRIPE_WEBHOOK_SECRET) {
    event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } else {
    event = JSON.parse(rawBody.toString());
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
