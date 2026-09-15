// Decides whether this deployment talks to real Stripe or runs in local
// "simulated payments" mode (payments are created locally and completed with
// POST /api/payments/internal/simulate/:orderId).
//
// The example values shipped in .env.example (sk_test_your_key,
// whsec_your_webhook_secret) must count as "not configured"; otherwise every
// checkout calls Stripe with a fake key and fails with 401.
const EXAMPLE_MARKERS = ['your_key', 'your_webhook', 'placeholder', 'change-me', 'changeme', 'xxx'];

function isRealSecret(value, prefix) {
  if (!value || !value.startsWith(prefix)) return false;
  const lower = value.toLowerCase();
  return !EXAMPLE_MARKERS.some((m) => lower.includes(m));
}

const isStripeConfigured = () => isRealSecret(process.env.STRIPE_SECRET_KEY, 'sk_');
const isWebhookSecretConfigured = () => isRealSecret(process.env.STRIPE_WEBHOOK_SECRET, 'whsec_');

module.exports = { isStripeConfigured, isWebhookSecretConfigured };
