import { describe, expect, it } from 'vitest';
import {
  ApiError,
  AuthKitError,
  ConfigError,
  ScimError,
  ValidationError,
  WebhookVerificationError,
} from '../errors.js';

describe('errors', () => {
  it.each([
    [new ConfigError('c'), 'ConfigError', 'CONFIG_ERROR', 500],
    [new ApiError('a', 404, { x: 1 }), 'ApiError', 'API_ERROR', 404],
    [new ValidationError('v', []), 'ValidationError', 'VALIDATION_ERROR', 400],
    [
      new WebhookVerificationError('w'),
      'WebhookVerificationError',
      'WEBHOOK_VERIFICATION_ERROR',
      401,
    ],
    [new ScimError('s', 409, 'uniqueness'), 'ScimError', 'SCIM_ERROR', 409],
  ])('%s keeps its class, name, code and status', (err, name, code, status) => {
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AuthKitError);
    expect(err.name).toBe(name);
    expect(err.code).toBe(code);
    expect(err.statusCode).toBe(status);
  });

  it('subclasses are distinguishable with instanceof', () => {
    expect(new WebhookVerificationError('w')).not.toBeInstanceOf(ValidationError);
    expect(new ScimError('s', 500)).not.toBeInstanceOf(ApiError);
  });

  it('keeps extra fields', () => {
    expect(new ApiError('a', 400, { detail: 1 }).response).toEqual({ detail: 1 });
    expect(new ScimError('s', 409, 'mutability').scimType).toBe('mutability');
  });
});
