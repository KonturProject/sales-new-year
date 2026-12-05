import { expect, test } from 'vitest';
import { leadLink } from './screen';

test('leadLink: страница руководства рядом с админкой, ключ после #, backend сохраняется', () => {
  expect(leadLink('https://x/y/admin.html?backend=b', 'k1')).toBe('https://x/y/snegurochki.html?backend=b#k=k1');
  expect(leadLink('https://konturproject.github.io/sales-new-year/admin.html?x=1#t', 'k-123')).toBe('https://konturproject.github.io/sales-new-year/snegurochki.html#k=k-123');
});
