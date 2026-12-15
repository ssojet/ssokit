import { afterEach, describe, expect, it, vi } from 'vitest';
import * as nodeCrypto from 'node:crypto';
import { WebhookVerificationError } from '@ssojet/ssokit-core/errors';
import { verifySignature } from '../verify.js';
import { SECRET, header, nowSec, sign } from './helpers.js';

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

const body = '{"event":"user.created"}';

function verify(
  h: string,
  opts: { rawBody?: string | Buffer; secret?: string; tolerance?: number } = {}
) {
  return verifySignature({
    rawBody: opts.rawBody ?? body,
    header: h,
    secret: opts.secret ?? SECRET,
    tolerance: opts.tolerance,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('verifySignature', () => {
  it('accepts a correct signature over the exact body', () => {
    expect(verify(header(body))).toBe(true);
  });

  it('accepts a Buffer body', () => {
    expect(verify(header(body), { rawBody: Buffer.from(body, 'utf8') })).toBe(true);
  });

  it('accepts uppercase hex and surrounding whitespace', () => {
    const t = nowSec();
    expect(verify(` t=${t} , v1=${sign(body, t).toUpperCase()} `)).toBe(true);
  });

  it('accepts when any one of several v1 signatures matches (secret rotation)', () => {
    const t = nowSec();
    const h = `t=${t},v1=${sign(body, t, 'old-secret')},v1=${sign(body, t)}`;
    expect(verify(h)).toBe(true);
  });

  it('rejects a signature made with another secret', () => {
    expect(() => verify(header(body, nowSec(), 'other-secret'))).toThrow(WebhookVerificationError);
  });

  it('rejects a modified body', () => {
    const h = header(body);
    expect(() => verify(h, { rawBody: body.replace('user', 'team') })).toThrow(/mismatch/);
  });

  it('rejects a signature whose timestamp was changed', () => {
    const t = nowSec();
    expect(() => verify(`t=${t - 1},v1=${sign(body, t)}`)).toThrow(/mismatch/);
  });

  it('rejects a valid signature followed by junk (no lenient hex decoding)', () => {
    const t = nowSec();
    expect(() => verify(`t=${t},v1=${sign(body, t)}zz`)).toThrow(WebhookVerificationError);
  });

  it('rejects a truncated signature', () => {
    const t = nowSec();
    expect(() => verify(`t=${t},v1=${sign(body, t).slice(0, 62)}`)).toThrow(/mismatch/);
  });

  it('rejects malformed headers', () => {
    const t = nowSec();
    const sig = sign(body, t);
    for (const h of ['', 'garbage', `v1=${sig}`, `t=${t}`, `t=,v1=${sig}`, `t=${t},v0=${sig}`]) {
      expect(() => verify(h), h).toThrow(WebhookVerificationError);
    }
  });

  it('rejects two timestamps', () => {
    const t = nowSec();
    expect(() => verify(`t=${t},t=${t + 1},v1=${sign(body, t)}`)).toThrow(/format/);
  });

  it('rejects a non-numeric or partly numeric timestamp', () => {
    const t = nowSec();
    expect(() => verify(`t=${t}abc,v1=${sign(body, t)}`)).toThrow(/timestamp/);
    expect(() => verify(`t=-${t},v1=${sign(body, t)}`)).toThrow(/timestamp/);
    expect(() => verify(`t=1e9,v1=${sign(body, t)}`)).toThrow(/timestamp/);
  });

  it('refuses an empty secret', () => {
    // HMAC with an empty key is computable by anyone.
    expect(() => verify(header(body, nowSec(), ''), { secret: '' })).toThrow(/secret is empty/);
  });

  it('refuses a negative or non-finite tolerance', () => {
    expect(() => verify(header(body), { tolerance: -1 })).toThrow(/tolerance/);
    expect(() => verify(header(body), { tolerance: Number.NaN })).toThrow(/tolerance/);
  });

  describe('timestamp tolerance (replay protection)', () => {
    const now = 1_800_000_000;

    function at(t: number) {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(now * 1000));
      return `t=${t},v1=${sign(body, t)}`;
    }

    it('accepts exactly at the default 300 s boundary', () => {
      expect(verify(at(now - 300))).toBe(true);
      expect(verify(at(now + 300))).toBe(true);
    });

    it('rejects one second past the default boundary, in either direction', () => {
      expect(() => verify(at(now - 301))).toThrow(/tolerance/);
      expect(() => verify(at(now + 301))).toThrow(/tolerance/);
    });

    it('rejects a day-old replay of a correctly signed delivery', () => {
      expect(() => verify(at(now - 86_400))).toThrow(/tolerance/);
    });

    it('honours a custom tolerance', () => {
      expect(verify(at(now - 30), { tolerance: 30 })).toBe(true);
      expect(() => verify(at(now - 31), { tolerance: 30 })).toThrow(/tolerance/);
    });

    it('with tolerance 0 accepts only the current second', () => {
      expect(verify(at(now), { tolerance: 0 })).toBe(true);
      expect(() => verify(at(now - 1), { tolerance: 0 })).toThrow(/tolerance/);
    });
  });

  it('compares with crypto.timingSafeEqual', () => {
    const spy = vi.mocked(nodeCrypto.timingSafeEqual);
    spy.mockClear();
    verify(header(body));
    expect(spy).toHaveBeenCalledTimes(1);
    const [a, b] = spy.mock.calls[0]!;
    expect(a).toHaveLength(32);
    expect(b).toHaveLength(32);
  });
});
