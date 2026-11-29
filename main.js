const form = document.getElementById('search-form');
const input = document.getElementById('q');
const button = document.getElementById('search-button');
const summary = document.getElementById('summary');
const list = document.getElementById('results');

const STATUS_LABELS = {
  available: 'Available',
  unavailable: 'All copies out',
  on_order: 'On order',
  unknown: 'Status unknown',
};

let inflight = null;

document.getElementById('theme-toggle').addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('theme', dark ? 'dark' : 'light');
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const query = input.value.trim();
  if (query) search(query);
});

// Support shareable links like /?q=dune and the back button.
window.addEventListener('popstate', () => loadFromUrl());
loadFromUrl();

function loadFromUrl() {
  const q = new URLSearchParams(location.search).get('q');
  if (q) {
    input.value = q;
    search(q, { pushState: false });
  }
}

async function search(query, { pushState = true } = {}) {
  // Cancel any earlier search so a slow response can't overwrite a newer one.
  inflight?.abort();
  const controller = (inflight = new AbortController());

  if (pushState) history.pushState(null, '', `?q=${encodeURIComponent(query)}`);
  setBusy(true);
  summary.className = '';
  summary.replaceChildren(el('span', { className: 'spinner' }), 'Checking the library…');
  list.replaceChildren();

  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Server error ${res.status}`), { searchUrl: data.searchUrl });
    render(query, data);
  } catch (err) {
    if (err.name === 'AbortError') return;
    summary.className = 'error';
    summary.replaceChildren(err.message, ' ');
    if (err.searchUrl) summary.append(link(err.searchUrl, 'Search the library site directly'));
  } finally {
    if (inflight === controller) {
      inflight = null;
      setBusy(false);
    }
  }
}

function render(query, { items, total, searchUrl }) {
  if (!items.length) {
    summary.replaceChildren(`No matches for “${query}”. `, link(searchUrl, 'Try on the library site'));
    return;
  }
  const onShelf = items.filter((i) => i.status === 'available').length;
  summary.replaceChildren(
    `${onShelf} of ${items.length} edition${items.length === 1 ? '' : 's'} available now`,
    total > items.length ? ` (showing first page of ${total} results) · ` : ' · ',
    link(searchUrl, 'All results'),
  );
  list.replaceChildren(...items.map(card));
}

function card(item) {
  const cover = item.cover
    ? el('img', { src: item.cover, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' })
    : el('div', { className: 'noimg' });

  const meta = [item.authors.join('; '), item.format, item.year].filter(Boolean).join(' · ');

  const details = [];
  if (item.totalCopies > 0) details.push(`${item.availableCopies} of ${item.totalCopies} copies in`);
  if (item.holds > 0) details.push(`${item.holds} hold${item.holds === 1 ? '' : 's'}`);

  return el('li', { className: 'card' },
    cover,
    el('div', {},
      el('h2', {}, item.subtitle ? `${item.title}: ${item.subtitle}` : item.title),
      el('p', { className: 'meta' }, meta),
      el('div', { className: 'row' },
        el('span', { className: `badge ${item.status}` }, STATUS_LABELS[item.status] ?? STATUS_LABELS.unknown),
        details.length ? el('span', {}, details.join(' · ')) : '',
        link(item.url, item.status === 'available' ? 'View / place hold' : 'Place hold'),
      ),
    ),
  );
}

function link(href, text) {
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
}

// Tiny DOM helper: all text goes through text nodes, never innerHTML.
function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function setBusy(busy) {
  button.disabled = busy;
  button.textContent = busy ? 'Searching…' : 'Search';
}
