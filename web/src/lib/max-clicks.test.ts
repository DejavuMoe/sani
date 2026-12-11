import { expect, test } from 'vitest';
import { normalizeCount, validMaxClicks } from './max-clicks';

test('visit limits allow blank clearing and safe integers within the server range', () => {
  for (const value of ['', '  ', '1', ' 5 ', '1000000000000', '1,000', '1 000 000', '１０', '2_500']) expect(validMaxClicks(value), value).toBe(true);
  for (const value of ['0', '-1', '01', '1.5', '1e3', 'Infinity', 'NaN', '1000000000001', '9007199254740993', '9'.repeat(309), '1,00', '10,000,0']) {
    expect(validMaxClicks(value), value).toBe(false);
  }
});

test('typed counts read as the number they show', () => {
  expect(normalizeCount(' 1,000 ')).toBe('1000');
  expect(normalizeCount('１２，３４５')).toBe('12345');
  expect(normalizeCount('1.5')).toBe('1.5');
});
