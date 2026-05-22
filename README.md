# ecommerce-payment-service

Payment microservice — Stripe payment intents and webhooks.

## Setup

```bash
npm install
cp .env.example .env
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

Runs on **port 4006**. Stripe webhook: `POST /webhooks/stripe` (direct to this service URL).

Dev mode without Stripe keys uses simulated payment intents.

## Vercel Deployment

Set all env vars from `.env.example`. Configure Stripe webhook to point to `https://your-payment-service.vercel.app/webhooks/stripe`.
