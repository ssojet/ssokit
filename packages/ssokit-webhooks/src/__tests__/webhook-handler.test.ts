import { describe, expect, it, vi } from 'vitest';
import { createExpressWebhookHandler, createWebhookHandler } from '../webhook-handler.js';
import { SECRET, header, nowSec, userCreated } from './helpers.js';

const body = JSON.stringify(userCreated);

function request(rawBody: string, signature?: string, name = 'x-ssojet-signature') {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (signature !== undefined) headers.set(name, signature);
  return new Request('https://app.example.com/api/webhooks/ssojet', {
    method: 'POST',
    headers,
    body: rawBody,
  });
}

describe('createWebhookHandler (Fetch API)', () => {
  it('dispatches a verified event to its handler and answers 200', async () => {
    const onUser = vi.fn();
    const fallback = vi.fn();
    const handle = createWebhookHandler({
      secret: SECRET,
      handlers: { 'user.created': onUser, '*': fallback },
    });

    const res = await handle(request(body, header(body)));

    expect(res.status).toBe(200);
    expect(onUser).toHaveBeenCalledTimes(1);
    expect(onUser.mock.calls[0]![0]).toMatchObject({ event: 'user.created', event_id: 'evt_1' });
    expect(fallback).not.toHaveBeenCalled();
  });

  it('accepts the x-webhook-signature header too', async () => {
    const onUser = vi.fn();
    const handle = createWebhookHandler({ secret: SECRET, handlers: { 'user.created': onUser } });
    const res = await handle(request(body, header(body), 'x-webhook-signature'));
    expect(res.status).toBe(200);
    expect(onUser).toHaveBeenCalled();
  });

  it('falls back to the * handler', async () => {
    const fallback = vi.fn();
    const handle = createWebhookHandler({ secret: SECRET, handlers: { '*': fallback } });
    expect((await handle(request(body, header(body)))).status).toBe(200);
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it('answers 401 without a signature and never runs a handler', async () => {
    const onUser = vi.fn();
    const handle = createWebhookHandler({ secret: SECRET, handlers: { 'user.created': onUser } });
    const res = await handle(request(body));
    expect(res.status).toBe(401);
    expect(onUser).not.toHaveBeenCalled();
  });

  it('answers 401 (not 500) for a forged signature and does not report it as an error', async () => {
    const onUser = vi.fn();
    const onError = vi.fn();
    const handle = createWebhookHandler({
      secret: SECRET,
      handlers: { 'user.created': onUser },
      onError,
    });
    const res = await handle(request(body, header(body, nowSec(), 'attacker-secret')));
    expect(res.status).toBe(401);
    expect(onUser).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('answers 401 for a stale (replayed) delivery', async () => {
    const onUser = vi.fn();
    const handle = createWebhookHandler({ secret: SECRET, handlers: { 'user.created': onUser } });
    const res = await handle(request(body, header(body, nowSec() - 3600)));
    expect(res.status).toBe(401);
    expect(onUser).not.toHaveBeenCalled();
  });

  it('passes the tolerance option through', async () => {
    const handle = createWebhookHandler({ secret: SECRET, tolerance: 10 });
    expect((await handle(request(body, header(body, nowSec() - 60)))).status).toBe(401);
    const lenient = createWebhookHandler({ secret: SECRET, tolerance: 120 });
    expect((await lenient(request(body, header(body, nowSec() - 60)))).status).toBe(200);
  });

  it('answers 400 for a correctly signed body that is not a valid event', async () => {
    const onError = vi.fn();
    const handle = createWebhookHandler({ secret: SECRET, onError });
    const bad = JSON.stringify({ event: 'user.created', event_id: 'e', created_at: 'x', data: {} });
    expect((await handle(request(bad, header(bad)))).status).toBe(400);
    expect((await handle(request('not json', header('not json')))).status).toBe(400);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('answers 500 and reports the event when the handler throws, so the sender retries', async () => {
    const onError = vi.fn();
    const handle = createWebhookHandler({
      secret: SECRET,
      handlers: {
        'user.created': () => {
          throw new Error('db down');
        },
      },
      onError,
    });
    const res = await handle(request(body, header(body)));
    expect(res.status).toBe(500);
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'db down' }),
      expect.objectContaining({ event: 'user.created' })
    );
  });

  it('answers 401 when the configured secret is empty', async () => {
    const handle = createWebhookHandler({ secret: '' });
    const res = await handle(request(body, header(body, nowSec(), '')));
    expect(res.status).toBe(401);
  });
});

function fakeRes() {
  const res = {
    statusCode: 0,
    payload: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.payload = payload;
      return res;
    },
  };
  return res;
}

describe('createExpressWebhookHandler', () => {
  it('verifies a raw Buffer body as produced by express.raw()', async () => {
    // Before the fix the Buffer was JSON.stringify-ed, so this always failed.
    const onUser = vi.fn();
    const handle = createExpressWebhookHandler({
      secret: SECRET,
      handlers: { 'user.created': onUser },
    });
    const res = fakeRes();
    await handle({ body: Buffer.from(body), headers: { 'x-ssojet-signature': header(body) } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.payload).toEqual({ received: true });
    expect(onUser).toHaveBeenCalledTimes(1);
  });

  it('verifies a string body', async () => {
    const handle = createExpressWebhookHandler({ secret: SECRET });
    const res = fakeRes();
    await handle({ body, headers: { 'x-ssojet-signature': header(body) } }, res);
    expect(res.statusCode).toBe(200);
  });

  it('answers 401 for a bad signature', async () => {
    const onUser = vi.fn();
    const handle = createExpressWebhookHandler({
      secret: SECRET,
      handlers: { 'user.created': onUser },
    });
    const res = fakeRes();
    await handle(
      { body: Buffer.from(body), headers: { 'x-ssojet-signature': header(body, nowSec(), 'x') } },
      res
    );
    expect(res.statusCode).toBe(401);
    expect(onUser).not.toHaveBeenCalled();
  });

  it('answers 401 without a signature', async () => {
    const handle = createExpressWebhookHandler({ secret: SECRET });
    const res = fakeRes();
    await handle({ body: Buffer.from(body), headers: {} }, res);
    expect(res.statusCode).toBe(401);
  });

  it('refuses a body already parsed by express.json(), with a clear error', async () => {
    const onError = vi.fn();
    const handle = createExpressWebhookHandler({ secret: SECRET, onError });
    const res = fakeRes();
    await handle({ body: userCreated, headers: { 'x-ssojet-signature': header(body) } }, res);
    expect(res.statusCode).toBe(500);
    expect(onError.mock.calls[0]![0].message).toMatch(/express\.raw/);
  });

  it('uses the first value of a repeated signature header', async () => {
    const handle = createExpressWebhookHandler({ secret: SECRET });
    const res = fakeRes();
    await handle(
      { body: Buffer.from(body), headers: { 'x-ssojet-signature': [header(body), 'junk'] } },
      res
    );
    expect(res.statusCode).toBe(200);
  });
});
