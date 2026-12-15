import { createHmac } from 'node:crypto';

export const SECRET = 'whsec_test_secret';

export function sign(body: string, timestamp: number, secret = SECRET): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function header(body: string, timestamp = nowSec(), secret = SECRET): string {
  return `t=${timestamp},v1=${sign(body, timestamp, secret)}`;
}

export function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

export const userCreated = {
  event: 'user.created',
  event_id: 'evt_1',
  created_at: '2026-12-01T00:00:00Z',
  data: {
    user: {
      id: 'usr_1',
      email: 'ada@example.com',
      created_at: '2026-12-01T00:00:00Z',
    },
  },
};
