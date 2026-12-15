import { describe, expect, it } from 'vitest';
import { ValidationError } from '@ssojet/ssokit-core/errors';
import {
  isMemberAddedEvent,
  isUserCreatedEvent,
  isUserUpdatedEvent,
  parseEvent,
} from '../parser.js';
import { userCreated } from './helpers.js';

describe('parseEvent', () => {
  it('parses a valid event', () => {
    const event = parseEvent(JSON.stringify(userCreated));
    expect(isUserCreatedEvent(event)).toBe(true);
    expect(isMemberAddedEvent(event)).toBe(false);
  });

  it('throws ValidationError for invalid JSON', () => {
    expect(() => parseEvent('{')).toThrow(ValidationError);
    expect(() => parseEvent('{')).toThrow(/Invalid JSON/);
  });

  it('throws ValidationError for an unknown event type', () => {
    expect(() => parseEvent(JSON.stringify({ ...userCreated, event: 'user.exploded' }))).toThrow(
      ValidationError
    );
  });

  it('throws ValidationError for an invalid email', () => {
    const bad = { ...userCreated, data: { user: { ...userCreated.data.user, email: 'nope' } } };
    expect(() => parseEvent(JSON.stringify(bad))).toThrow(ValidationError);
  });

  it('rejects a payload that belongs to another event type', () => {
    // A team.member.added payload labelled user.created used to pass, because
    // data was checked against the union of every payload schema.
    const mislabelled = {
      event: 'user.created',
      event_id: 'evt_2',
      created_at: '2026-12-01T00:00:00Z',
      data: {
        organizationId: 'org_1',
        memberId: 'mem_1',
        userId: 'usr_1',
        email: 'ada@example.com',
        role: 'admin',
      },
    };
    expect(() => parseEvent(JSON.stringify(mislabelled))).toThrow(ValidationError);
    expect(parseEvent(JSON.stringify({ ...mislabelled, event: 'team.member.added' })).event).toBe(
      'team.member.added'
    );
  });

  it('keeps the fields of the schema that matches the event type', () => {
    // With the old union, this user.updated payload matched the user.created
    // schema first and lost modified_at.
    const updated = {
      event: 'user.updated',
      event_id: 'evt_3',
      created_at: '2026-12-01T00:00:00Z',
      data: {
        user: {
          id: 'usr_1',
          email: 'ada@example.com',
          created_at: '2026-01-01T00:00:00Z',
          modified_at: '2026-12-01T00:00:00Z',
        },
      },
    };
    const event = parseEvent(JSON.stringify(updated));
    expect(isUserUpdatedEvent(event)).toBe(true);
    expect(event.data).toEqual({
      user: { id: 'usr_1', email: 'ada@example.com', modified_at: '2026-12-01T00:00:00Z' },
    });
  });
});
