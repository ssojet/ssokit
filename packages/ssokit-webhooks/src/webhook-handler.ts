import type { WebhookEvent } from '@ssojet/ssokit-core';
import { ValidationError, WebhookVerificationError } from '@ssojet/ssokit-core/errors';
import { parseEvent } from './parser.js';
import { verifySignature } from './verify.js';

/**
 * Webhook event handler function type
 */
export type WebhookEventHandler = (event: WebhookEvent) => Promise<void> | void;

/**
 * Webhook handler options
 */
export interface WebhookHandlerOptions {
  /**
   * Secret key for verifying webhook signatures
   */
  secret: string;

  /**
   * Maximum age (and clock skew) of a webhook, in seconds. Default 300.
   */
  tolerance?: number;

  /**
   * Event handlers for different webhook events
   */
  handlers?: {
    // User events
    'user.created'?: WebhookEventHandler;
    'user.updated'?: WebhookEventHandler;
    'user.deleted'?: WebhookEventHandler;

    // Group events
    'group.created'?: WebhookEventHandler;
    'group.updated'?: WebhookEventHandler;
    'group.deleted'?: WebhookEventHandler;

    // User-group membership events
    'user.group.added'?: WebhookEventHandler;
    'user.group.removed'?: WebhookEventHandler;

    // Invitation events
    'invitation.sent'?: WebhookEventHandler;
    'invitation.accepted'?: WebhookEventHandler;
    'invitation.revoked'?: WebhookEventHandler;

    // Tenant events
    'tenant.created'?: WebhookEventHandler;

    // Legacy team events
    'team.member.added'?: WebhookEventHandler;
    'team.member.removed'?: WebhookEventHandler;
    'team.member.role_updated'?: WebhookEventHandler;

    // Catch-all handler for events without specific handlers
    '*'?: WebhookEventHandler;
  };

  /**
   * Optional callback for handling errors
   */
  onError?: (error: Error, event?: WebhookEvent) => void;
}

interface WebhookResult {
  status: number;
  error?: string;
}

function report(options: WebhookHandlerOptions, err: unknown, event?: WebhookEvent): void {
  const error = err instanceof Error ? err : new Error(String(err));
  if (options.onError) {
    options.onError(error, event);
  } else {
    console.error(
      event ? `Error handling webhook event ${event.event}:` : 'Error processing webhook:',
      error
    );
  }
}

/**
 * Verifies, parses and dispatches one delivery. Shared by both adapters so
 * that they answer the same way:
 * - 401 for a missing or invalid signature (including a stale timestamp),
 * - 400 for a correctly signed body that is not a valid event,
 * - 500 when the application's handler throws, so the sender retries,
 * - 200 otherwise.
 */
async function processWebhook(
  options: WebhookHandlerOptions,
  body: string,
  signature: string | undefined
): Promise<WebhookResult> {
  if (!signature) {
    return { status: 401, error: 'Missing signature' };
  }

  try {
    verifySignature({
      rawBody: body,
      header: signature,
      secret: options.secret,
      tolerance: options.tolerance,
    });
  } catch (err) {
    if (err instanceof WebhookVerificationError) {
      return { status: 401, error: 'Invalid signature' };
    }
    report(options, err);
    return { status: 500, error: 'Webhook processing error' };
  }

  let event: WebhookEvent;
  try {
    event = parseEvent(body);
  } catch (err) {
    if (err instanceof ValidationError) {
      report(options, err);
      return { status: 400, error: 'Invalid webhook payload' };
    }
    report(options, err);
    return { status: 500, error: 'Webhook processing error' };
  }

  const handler =
    options.handlers?.[event.event as keyof NonNullable<typeof options.handlers>] ??
    options.handlers?.['*'];

  if (handler) {
    try {
      await handler(event);
    } catch (err) {
      report(options, err, event);
      return { status: 500, error: 'Webhook handler error' };
    }
  }

  return { status: 200 };
}

/**
 * Create a webhook handler that can be used in API routes
 *
 * @example
 * ```typescript
 * // In your Next.js API route: app/api/webhooks/ssojet/route.ts
 * import { createWebhookHandler } from '@ssojet/ssokit-webhooks';
 *
 * const handler = createWebhookHandler({
 *   secret: process.env.SSOJET_WEBHOOK_SECRET!,
 *   handlers: {
 *     'user.created': async (event) => {
 *       console.log('New user created:', event.data.user);
 *       // Your custom logic here
 *     },
 *     'invitation.accepted': async (event) => {
 *       console.log('Invitation accepted:', event.data);
 *       // Your custom logic here
 *     },
 *     '*': async (event) => {
 *       console.log('Unhandled event:', event.event);
 *     }
 *   },
 * });
 *
 * export async function POST(request: Request) {
 *   return handler(request);
 * }
 * ```
 */
export function createWebhookHandler(options: WebhookHandlerOptions) {
  return async (request: Request): Promise<Response> => {
    let body: string;
    try {
      // The signature covers the exact bytes sent, so read the raw text.
      body = await request.text();
    } catch (err) {
      report(options, err);
      return new Response('Webhook processing error', { status: 500 });
    }

    const signature =
      request.headers.get('x-ssojet-signature') ??
      request.headers.get('x-webhook-signature') ??
      undefined;

    const result = await processWebhook(options, body, signature);
    return new Response(result.error ?? 'Webhook received', { status: result.status });
  };
}

/**
 * Helper function to create a webhook handler for Express.js
 *
 * @example
 * ```typescript
 * import express from 'express';
 * import { createExpressWebhookHandler } from '@ssojet/ssokit-webhooks';
 *
 * const app = express();
 *
 * app.post('/webhooks/ssojet',
 *   express.raw({ type: 'application/json' }),
 *   createExpressWebhookHandler({
 *     secret: process.env.SSOJET_WEBHOOK_SECRET!,
 *     handlers: {
 *       'user.created': async (event) => {
 *         console.log('New user:', event.data.user);
 *       },
 *     },
 *   })
 * );
 * ```
 */
export function createExpressWebhookHandler(options: WebhookHandlerOptions) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async (req: any, res: any) => {
    // The signature covers the exact bytes sent. Re-serialising a parsed body
    // (express.json()) does not reproduce them, so require the raw body.
    let body: string;
    if (Buffer.isBuffer(req.body)) {
      body = req.body.toString('utf8');
    } else if (typeof req.body === 'string') {
      body = req.body;
    } else {
      report(
        options,
        new Error(
          'Webhook route needs the raw request body. Mount it with ' +
            "express.raw({ type: 'application/json' }) and before express.json()."
        )
      );
      return res.status(500).json({ error: 'Webhook processing error' });
    }

    const header = req.headers?.['x-ssojet-signature'] ?? req.headers?.['x-webhook-signature'];
    const signature = Array.isArray(header) ? header[0] : header;

    const result = await processWebhook(
      options,
      body,
      typeof signature === 'string' ? signature : undefined
    );
    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.status(200).json({ received: true });
  };
}
