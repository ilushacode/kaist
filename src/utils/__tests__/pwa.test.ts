import { describe, it, expect } from 'vitest';
import { isStandaloneMode } from '../pwa';

describe('isStandaloneMode', () => {
  it('возвращает boolean', () => {
    expect(typeof isStandaloneMode()).toBe('boolean');
  });

  it('в jsdom без standalone-режима возвращает false', () => {
    expect(isStandaloneMode()).toBe(false);
  });
});
