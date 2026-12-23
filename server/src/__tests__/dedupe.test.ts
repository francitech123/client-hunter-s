import { describe, expect, it } from 'vitest';
import { dedupeKey, domainOf, isPlatformDomain } from '../services/dedupe.js';

describe('dedupeKey', () => {
  it('uses the domain when a business has its own website', () => {
    expect(dedupeKey({ name: 'A', website: 'https://www.Example.com/menu' })).toBe('d:example.com');
    expect(dedupeKey({ name: 'B', website: 'example.com' })).toBe('d:example.com');
  });
  it('falls back to name, city and country', () => {
    expect(dedupeKey({ name: 'Obe  Kitchen!', city: 'Lagos', country: 'Nigeria' })).toBe('n:obekitchen|lagos|nigeria');
  });
  it('does not treat social profiles as a business domain', () => {
    expect(isPlatformDomain('https://facebook.com/obekitchen')).toBe(true);
    expect(dedupeKey({ name: 'Obe', city: 'Lagos', website: 'https://instagram.com/obe' })).toBe('n:obe|lagos|');
  });
  it('parses domains safely', () => {
    expect(domainOf('not a url at all')).toBeNull();
    expect(domainOf(undefined)).toBeNull();
  });
});
