import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSearchUrl, parseSearchPage } from '../lib/bibliocommons.js';

function page(state) {
  return `<html><body><script type="application/json" data-iso-key="_0">${JSON.stringify(state)}</script></body></html>`;
}

function bib(id, title, format, availability) {
  return { id, briefInfo: { title, format, authors: ['Author, A'] }, availability };
}

const fixture = page({
  entities: {
    bibs: {
      A: bib('A', 'Fourth Wing', 'BK', { status: 'AVAILABLE', availableCopies: 2, totalCopies: 33, heldCopies: 9 }),
      B: bib('B', 'Fourth Wing', 'EBOOK', { status: 'UNAVAILABLE', availableCopies: 0, totalCopies: 11, heldCopies: 26 }),
      C: bib('C', 'Fourth Wing', 'EBOOK', { status: 'AVAILABLE', availableCopies: 0, totalCopies: 0, heldCopies: 0 }),
      D: bib('D', 'Graphic Novel', 'BK', { status: 'ON_ORDER', availableCopies: 0, totalCopies: 8, heldCopies: 1 }),
      E: bib('E', 'Odd One', 'BK', { status: 'AVAILABLE', availableCopies: 0, totalCopies: 4, heldCopies: 3 }),
    },
  },
  search: {
    catalogSearch: {
      results: [
        { representative: 'A', manifestations: ['A', 'B'] },
        { representative: 'C', manifestations: ['C'] },
        { representative: 'D', manifestations: ['D', 'missing'] },
        { representative: 'E' },
      ],
      pagination: { count: 4 },
    },
  },
});

test('returns every edition, including checked-out ones', () => {
  const { total, items } = parseSearchPage(fixture);
  assert.equal(total, 4);
  assert.deepEqual(items.map((i) => [i.id, i.format, i.status]), [
    ['A', 'Book', 'available'],
    ['B', 'eBook', 'unavailable'],
    ['C', 'eBook', 'available'],
    ['D', 'Book', 'on_order'],
    ['E', 'Book', 'unavailable'],
  ]);
});

test('includes copy counts, holds and a direct record link', () => {
  const [first] = parseSearchPage(fixture).items;
  assert.equal(first.availableCopies, 2);
  assert.equal(first.totalCopies, 33);
  assert.equal(first.holds, 9);
  assert.equal(first.url, 'https://sccl.bibliocommons.com/v2/record/A');
});

test('empty results parse cleanly', () => {
  const { total, items } = parseSearchPage(page({ entities: { bibs: {} }, search: { catalogSearch: { results: [] } } }));
  assert.equal(total, 0);
  assert.deepEqual(items, []);
});

test('throws a clear error when the page layout changes', () => {
  assert.throws(() => parseSearchPage('<html>nothing here</html>'), /embedded state not found/);
});

test('search URL encodes the query and does not filter out checked-out titles', () => {
  const url = new URL(buildSearchUrl('Harry Potter & the "Stone"'));
  assert.equal(url.searchParams.get('query'), 'Harry Potter & the "Stone"');
  assert.equal(url.searchParams.get('f_STATUS'), null);
});
