# ecommerce-payment-service

Payment microservice — Stripe payment intents and webhooks, with a simulated mode for development.

## Setup

```bash
npm install
cp .env.example .env
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

Runs on **port 4006**. Stripe webhook: `POST /webhooks/stripe` (direct to this service URL).

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check: database `SELECT 1` (200 `ok` / 503 `degraded`) plus Stripe mode (`configured` / `simulated`); also at `/api/payments/health` |
| POST | `/webhooks/stripe` | Stripe events (signature-verified when Stripe is configured) |
| POST | `/api/payments/internal/create` | Create a payment for an order (internal, `X-Internal-Key`) |
| GET | `/api/payments/internal/:id` | Read a payment (internal) |
| POST | `/api/payments/internal/simulate/:orderId` | Mark a payment succeeded and notify order-service (internal; for simulated mode) |

## Stripe vs simulated payments

- **Simulated** (default): when `STRIPE_SECRET_KEY` is unset or still an example value (`sk_test_your_key`), payments are created locally and completed with `POST /api/payments/internal/simulate/:orderId`. Unsigned webhook JSON is accepted, for local testing.
- **Stripe**: set a real `STRIPE_SECRET_KEY` **and** `STRIPE_WEBHOOK_SECRET`. Webhooks without a valid signature are rejected (400), and they are refused entirely if the signing secret is missing, so nobody can mark an order paid with a forged event. If Stripe rejects a payment intent, checkout gets a `502 PAYMENT_PROVIDER_ERROR` and can be retried.

## Configuration

- `INTERNAL_API_KEY` must equal order-service's `PAYMENT_INTERNAL_KEY`.
- `ORDER_INTERNAL_KEY` must equal order-service's `INTERNAL_API_KEY`.
- `ORDER_SERVICE_URL` is a base URL (a trailing slash is stripped).

## Vercel Deployment

Set all env vars from `.env.example`. Configure the Stripe webhook to point to `https://your-payment-service.vercel.app/webhooks/stripe`.

## Monitoring

Point your monitor (e.g. ServiceLens: repo URL + deployed URL, health path `/health`) at `GET /health`. It returns 503 when the database is unreachable. Unexpected errors return a generic `500 INTERNAL_ERROR` to clients and are logged in full server-side.
