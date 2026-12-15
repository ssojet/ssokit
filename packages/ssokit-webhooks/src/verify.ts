import { createHmac, timingSafeEqual } from 'node:crypto';
import { WebhookVerificationError } from '@ssojet/ssokit-core/errors';

export interface VerifySignatureOptions {
  rawBody: Buffer | string;
  header: string;
  secret: string;
  tolerance?: number; // Time tolerance in seconds (default: 300 = 5 minutes)
}

const DEFAULT_TOLERANCE_SEC = 300;
/** A hex-encoded HMAC-SHA256: exactly 32 bytes. */
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/i;
const TIMESTAMP_PATTERN = /^\d{1,15}$/;

/**
 * Splits `t=...,v1=...,v1=...` into its parts. Values may contain '=', and a
 * key may appear more than once (several v1 signatures during secret rotation).
 */
function parseHeader(header: string): Map<string, string[]> {
  const parts = new Map<string, string[]>();
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!value) continue;
    const list = parts.get(key) ?? [];
    list.push(value);
    parts.set(key, list);
  }
  return parts;
}

/**
 * Verify SSOJet webhook signature
 *
 * Header format: t=<timestamp>,v1=<signature>
 * Signed payload: ${timestamp}.${rawBody}
 *
 * The comparison is constant-time, and a timestamp further than `tolerance`
 * seconds from now (in either direction) is rejected, which limits replays.
 * Deduplicate on `event_id` as well if a replay inside the window matters.
 *
 * @throws {WebhookVerificationError} if signature is invalid or timestamp is outside tolerance
 */
export function verifySignature({
  rawBody,
  header,
  secret,
  tolerance = DEFAULT_TOLERANCE_SEC,
}: VerifySignatureOptions): boolean {
  if (typeof secret !== 'string' || secret.length === 0) {
    // An empty key makes HMAC forgeable by anyone; never accept it.
    throw new WebhookVerificationError('Webhook secret is empty');
  }
  if (typeof header !== 'string' || header.length === 0) {
    throw new WebhookVerificationError('Missing webhook signature header');
  }
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new WebhookVerificationError(
      'Webhook tolerance must be a non-negative number of seconds'
    );
  }

  const body = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');

  const parts = parseHeader(header);
  const timestamps = parts.get('t') ?? [];
  const signatures = parts.get('v1') ?? [];

  if (timestamps.length !== 1 || signatures.length === 0) {
    throw new WebhookVerificationError(
      'Invalid webhook signature header format. Expected: t=<timestamp>,v1=<signature>'
    );
  }

  const timestamp = timestamps[0]!;
  if (!TIMESTAMP_PATTERN.test(timestamp)) {
    throw new WebhookVerificationError('Invalid timestamp in webhook signature header');
  }

  // Check timestamp tolerance
  const now = Math.floor(Date.now() / 1000);
  const webhookTime = Number(timestamp);

  if (Math.abs(now - webhookTime) > tolerance) {
    throw new WebhookVerificationError(
      `Webhook timestamp outside tolerance window. ` +
        `Timestamp: ${webhookTime}, Current: ${now}, Tolerance: ${tolerance}s`
    );
  }

  // Compute expected signature
  const signedPayload = `${timestamp}.${body}`;
  const expected = createHmac('sha256', secret).update(signedPayload, 'utf8').digest();

  // Timing-safe comparison against every v1 candidate. Malformed candidates
  // are skipped rather than decoded: Buffer.from(hex) silently drops invalid
  // characters, so only exact 64-character hex strings are compared.
  let matched = false;
  for (const candidate of signatures) {
    if (!SIGNATURE_PATTERN.test(candidate)) continue;
    const given = Buffer.from(candidate, 'hex');
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      matched = true;
    }
  }

  if (!matched) {
    throw new WebhookVerificationError('Webhook signature mismatch');
  }
  return true;
}
