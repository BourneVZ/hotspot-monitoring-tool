import { describe, expect, it } from 'vitest';
import { normalizeUniApiBaseUrl } from '../src/config.js';

describe('normalizeUniApiBaseUrl', () => {
  it('adds v1 when base url has no api path', () => {
    expect(normalizeUniApiBaseUrl('https://api.uniapi.io')).toBe('https://api.uniapi.io/v1');
  });

  it('keeps existing v1 path unchanged', () => {
    expect(normalizeUniApiBaseUrl('https://api.uniapi.io/v1')).toBe('https://api.uniapi.io/v1');
  });
});