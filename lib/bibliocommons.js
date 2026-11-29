// Parses BiblioCommons search pages. Each page embeds its full Redux state in
// <script type="application/json" data-iso-key="_0">, which is far more stable
// than scraping CSS classes and needs no DOM library.

export const LIBRARY_BASE = 'https://sccl.bibliocommons.com';

const STATE_RE = /<script type="application\/json" data-iso-key="_0">([\s\S]*?)<\/script>/;

const FORMAT_LABELS = {
  BK: 'Book',
  EBOOK: 'eBook',
  AB: 'Audiobook',
  AUDIOBOOK: 'Audiobook',
  LPRINT: 'Large print',
  GRAPHIC_NOVEL: 'Graphic novel',
};

export function buildSearchUrl(query) {
  const params = new URLSearchParams({
    query,
    searchType: 'keyword',
    f_FORMAT: 'EBOOK|BK',
  });
  return `${LIBRARY_BASE}/v2/search?${params}`;
}

// Collapse the library's many status codes into four states the UI understands.
function normalizeStatus(a) {
  const s = a?.status;
  if (s === 'AVAILABLE') {
    // eBooks with 0/0 copies are typically "always available" licences;
    // physical items need at least one copy on the shelf.
    if (a.availableCopies > 0 || a.totalCopies === 0) return 'available';
    return 'unavailable';
  }
  if (s === 'ON_ORDER') return 'on_order';
  if (s === 'UNAVAILABLE' || s === 'NOT_AVAILABLE' || s === 'CHECKED_OUT') return 'unavailable';
  return 'unknown';
}

export function parseSearchPage(html) {
  const match = html.match(STATE_RE);
  if (!match) throw new Error('Library page format changed: embedded state not found');

  const state = JSON.parse(match[1]);
  const bibs = state?.entities?.bibs ?? {};
  const results = state?.search?.catalogSearch?.results ?? [];

  const items = [];
  for (const group of results) {
    for (const id of group.manifestations ?? [group.representative]) {
      const bib = bibs[id];
      if (!bib) continue;
      const info = bib.briefInfo ?? {};
      const a = bib.availability ?? {};
      items.push({
        id,
        title: info.title ?? 'Untitled',
        subtitle: info.subtitle ?? null,
        authors: info.authors ?? [],
        year: info.publicationDate ?? null,
        format: FORMAT_LABELS[info.format] ?? info.format ?? 'Item',
        language: info.primaryLanguage ?? null,
        cover: info.jacket?.medium ?? null,
        status: normalizeStatus(a),
        availableCopies: a.availableCopies ?? 0,
        totalCopies: a.totalCopies ?? 0,
        holds: a.heldCopies ?? 0,
        url: `${LIBRARY_BASE}/v2/record/${id}`,
      });
    }
  }

  return {
    total: state?.search?.catalogSearch?.pagination?.count ?? items.length,
    items,
  };
}
