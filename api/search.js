// Vercel serverless function: GET /api/search?q=<title>
// Proxies the library search (the browser can't fetch it directly due to CORS)
// and returns availability for every matching edition, not just the first hit.
import { buildSearchUrl, parseSearchPage } from '../lib/bibliocommons.js';

const MAX_QUERY_LENGTH = 200;
const UPSTREAM_TIMEOUT_MS = 8000;

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Accept the old `bookTitle` param so any bookmarked/old clients keep working.
  const raw = req.query.q ?? req.query.bookTitle;
  const query = typeof raw === 'string' ? raw.trim() : '';
  if (!query) return res.status(400).json({ error: 'Enter a book title to search.' });
  if (query.length > MAX_QUERY_LENGTH) {
    return res.status(400).json({ error: `Search is limited to ${MAX_QUERY_LENGTH} characters.` });
  }

  const searchUrl = buildSearchUrl(query);

  try {
    const upstream = await fetch(searchUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (library-book-checker)', Accept: 'text/html' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!upstream.ok) throw new Error(`Library responded with ${upstream.status}`);

    const { total, items } = parseSearchPage(await upstream.text());

    // Availability changes slowly; let Vercel's edge cache absorb repeat searches.
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({ query, searchUrl, total, items });
  } catch (err) {
    const timedOut = err.name === 'TimeoutError';
    console.error('search failed', { query, error: err.message });
    return res.status(timedOut ? 504 : 502).json({
      error: timedOut
        ? 'The library website took too long to respond. Try again.'
        : 'Could not read results from the library website.',
      searchUrl,
    });
  }
}
