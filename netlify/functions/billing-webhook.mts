import { createSupabaseStorageAdapter } from '../../src/services/supabase-storage'
import { getWorkspacePlan, isPlanId, setWorkspacePlan, type BillingRecord, type PlanId } from '../../src/services/billing-plans'
import {
  StripeError,
  getSubscription,
  planFromSubscription,
  stripeSecretKey,
  stripeWebhookSecret,
  subscriptionIsActive,
  verifyStripeWebhookSignature,
  type StripeSubscription,
} from '../../src/services/stripe'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
})

interface StripeEvent {
  id: string
  type: string
  data: { object: Record<string, unknown> }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

function periodEndIso(subscription: StripeSubscription): string | undefined {
  if (!Number.isFinite(subscription.current_period_end)) return undefined
  return new Date(subscription.current_period_end * 1000).toISOString()
}

function subscriptionRecord(subscription: StripeSubscription, plan: PlanId, now: Date): BillingRecord {
  return {
    plan,
    stripeCustomerId: subscription.customer,
    stripeSubscriptionId: subscription.id,
    status: subscription.status as BillingRecord['status'],
    currentPeriodEnd: periodEndIso(subscription),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    updatedAt: now.toISOString(),
  }
}

/**
 * Stripe webhook (M5): the only writer of the workspace billing record.
 *
 * Signature verification comes first and needs no Supabase — a request
 * with a bad signature is a 400 before anything else happens. Events we
 * do not act on (including events for subscriptions created outside
 * Ottimo, which carry no tenant metadata) are acknowledged with 200 so
 * Stripe stops retrying them; only a bad signature or a missing secret
 * answers otherwise. Every write is a full replace of the billing record,
 * so a duplicate delivery is a no-op in effect.
 *
 * Handled events:
 * - checkout.session.completed — payment succeeded: the workspace takes
 *   the plan from the session metadata (falling back to the subscription's
 *   price id), with the customer and subscription ids for the portal.
 * - customer.subscription.updated — plan/status sync: active, trialing
 *   and past_due keep the paid plan; anything else (canceled, unpaid,
 *   incomplete_expired) drops the workspace back to free.
 * - customer.subscription.deleted — the workspace goes back to free.
 *
 * No Stripe account exists yet (Adrian, 2026-12-09): until
 * STRIPE_WEBHOOK_SECRET is set in Netlify this answers 503, and Stripe
 * retries the delivery. The endpoint URL to register in the Stripe
 * dashboard is /.netlify/functions/billing-webhook.
 */
export default async (request: Request) => {
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed.' })

  const webhookSecret = stripeWebhookSecret()
  if (!webhookSecret) {
    console.error('[billing-webhook] STRIPE_WEBHOOK_SECRET is not set; cannot verify signatures')
    return json(503, { error: { code: 'BILLING_NOT_CONFIGURED', message: 'Billing is not set up yet.' } })
  }

  const rawBody = await request.text()
  if (!verifyStripeWebhookSignature(rawBody, request.headers.get('stripe-signature'), webhookSecret)) {
    console.warn('[billing-webhook] rejected event: signature verification failed')
    return json(400, { error: 'Invalid webhook signature.' })
  }

  let event: StripeEvent
  try {
    event = JSON.parse(rawBody) as StripeEvent
  } catch {
    return json(400, { error: 'Invalid webhook payload.' })
  }
  if (!event || typeof event.type !== 'string' || !event.data || typeof event.data.object !== 'object') {
    return json(400, { error: 'Invalid webhook payload.' })
  }

  const supabaseUrl = process.env.SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY
  if (!supabaseUrl || !secretKey) return json(503, { error: 'Authentication is not configured.' })

  const prices = {
    priceImprove: process.env.STRIPE_PRICE_IMPROVE ?? '',
    pricePartner: process.env.STRIPE_PRICE_PARTNER ?? '',
  }
  const adapter = createSupabaseStorageAdapter({ url: supabaseUrl, secretKey })
  const now = new Date()

  try {
    if (event.type === 'checkout.session.completed') {
      const sessionObject = asRecord(event.data.object)
      const tenantId = stringField(asRecord(sessionObject.metadata), 'tenant_id')
      const metadataPlan = stringField(asRecord(sessionObject.metadata), 'plan')
      const subscriptionId = stringField(sessionObject, 'subscription')
      const customerId = stringField(sessionObject, 'customer')
      if (!tenantId || !isPlanId(metadataPlan) || metadataPlan === 'free' || !subscriptionId || !customerId) {
        console.log(`[billing-webhook] ignoring ${event.type}: missing tenant, plan, subscription or customer`)
        return json(200, { received: true })
      }
      // The session carries only the subscription id: fetch it for the
      // status and period end. If that fetch fails, the payment still
      // succeeded, so store the plan from the metadata and let the next
      // subscription event fill in the period end.
      const secret = stripeSecretKey()
      let subscription: StripeSubscription | undefined
      if (secret) {
        try {
          subscription = await getSubscription(secret, subscriptionId)
        } catch (error) {
          console.error(`[billing-webhook] could not fetch subscription ${subscriptionId} after checkout:`, error)
        }
      }
      if (subscription) {
        const plan = planFromSubscription(subscription, prices) ?? metadataPlan
        await setWorkspacePlan(adapter, tenantId, subscriptionRecord(subscription, plan, now))
      } else {
        await setWorkspacePlan(adapter, tenantId, {
          plan: metadataPlan,
          stripeCustomerId: customerId,
          stripeSubscriptionId: subscriptionId,
          status: 'active',
          cancelAtPeriodEnd: false,
          updatedAt: now.toISOString(),
        })
      }
      return json(200, { received: true })
    }

    if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object as unknown as StripeSubscription
      const tenantId = subscription.metadata?.tenant_id
      if (!tenantId) {
        console.log(`[billing-webhook] ignoring ${event.type}: no tenant in subscription metadata`)
        return json(200, { received: true })
      }
      const plan = planFromSubscription(subscription, prices)
      if (event.type === 'customer.subscription.deleted' || !subscriptionIsActive(subscription.status)) {
        // The subscription is over: back to free, keeping the Stripe ids
        // and the canceled status so the account page can say what ended.
        const previous = await getWorkspacePlan(adapter, tenantId)
        await setWorkspacePlan(adapter, tenantId, {
          plan: 'free',
          stripeCustomerId: subscription.customer ?? previous.stripeCustomerId,
          stripeSubscriptionId: subscription.id,
          status: 'canceled',
          currentPeriodEnd: periodEndIso(subscription),
          cancelAtPeriodEnd: false,
          updatedAt: now.toISOString(),
        })
        return json(200, { received: true })
      }
      if (!plan) {
        console.log(`[billing-webhook] ignoring ${event.type} for ${subscription.id}: plan cannot be determined`)
        return json(200, { received: true })
      }
      await setWorkspacePlan(adapter, tenantId, subscriptionRecord(subscription, plan, now))
      return json(200, { received: true })
    }

    console.log(`[billing-webhook] ignoring unhandled event type ${event.type}`)
    return json(200, { received: true })
  } catch (error) {
    if (error instanceof StripeError) {
      console.error(`[billing-webhook] Stripe request failed (${error.status}): ${error.message}`)
    } else {
      console.error('[billing-webhook] failed to handle event', error)
    }
    return json(500, { error: { code: 'BILLING_WEBHOOK_FAILED', message: 'The billing event could not be recorded.' } })
  }
}
