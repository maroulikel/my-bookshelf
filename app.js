(() => {
  'use strict';

  const SEASONS = {
    spring: { emoji: '🌸', label: 'Spring' },
    summer: { emoji: '☀️', label: 'Summer' },
    autumn: { emoji: '🍂', label: 'Autumn' },
    winter: { emoji: '❄️', label: 'Winter' },
  };
  // Order within a year. A winter that spans two years (has season_label)
  // counts at the end of its first year; unknown season sorts first.
  const SEASON_ORDER = { winter: 0, spring: 1, summer: 2, autumn: 3 };

  const state = { books: [] };
  const $ = (sel) => document.querySelector(sel);
  const grid = $('#grid');
  const dialog = $('#detail');
  const sheet = $('#sheet-inner');
  let lastTrigger = null;

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function seasonText(b) {
    if (b.season_label) {
      const s = SEASONS[b.season];
      return `${s ? s.emoji + ' ' : ''}${b.season_label}`;
    }
    if (!b.season) return String(b.year);
    const s = SEASONS[b.season];
    return `${s.emoji} ${s.label} ${b.year}`;
  }

  function readKey(b) {
    let order = -1;
    if (b.season) order = (b.season === 'winter' && b.season_label) ? 4 : SEASON_ORDER[b.season];
    return b.year * 10 + order;
  }

  function placeholder(b) {
    return `<div class="ph" role="img" aria-label="${esc(b.title_gr)}, cover not available">
      <span class="ph-t">${esc(b.title_gr)}</span><span class="ph-a">${esc(b.author_gr || b.author)}</span></div>`;
  }

  // Swap any cover that fails to load for a typographic placeholder.
  function wireImageFallbacks(root) {
    root.querySelectorAll('img[data-book]').forEach((img) => {
      const fail = () => {
        const b = state.books.find((x) => x.id === img.dataset.book);
        if (!b) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = placeholder(b);
        img.replaceWith(tmp.firstElementChild);
      };
      if (img.complete && img.naturalWidth === 0) fail();
      else img.addEventListener('error', fail, { once: true });
    });
  }

  // Bump when cover files are replaced, so browsers fetch the new images instead of cached ones.
  const COVER_VERSION = 2;
  const coverImg = (b, src, alt, eager) => (src
    ? `<img data-book="${esc(b.id)}" src="${esc(src)}?v=${COVER_VERSION}" alt="${esc(alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`
    : placeholder(b));

  // ---------- rendering ----------
  function cardHTML(b, i) {
    const hasEn = b.english_edition && b.cover_en;
    const slides = [`<div class="slide">${coverImg(b, b.cover_gr, `Greek cover of ${b.title_gr}`, i < 10)}</div>`];
    if (hasEn) slides.push(`<div class="slide">${coverImg(b, b.cover_en, `English cover of ${b.title_en}`, false)}</div>`);
    const carousel = hasEn
      ? `<button type="button" class="nav prev" aria-label="Show Greek cover" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>
         <button type="button" class="nav next" aria-label="Show English cover"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button>
         <div class="dots" aria-hidden="true"><span class="on"></span><span></span></div>`
      : (!b.english_edition ? '<span class="pill gr-only">Greek edition only</span>' : '');
    return `<li class="card" data-id="${esc(b.id)}">
      <div class="media">
        <div class="track">${slides.join('')}</div>
        <span class="pill badge">${esc(seasonText(b))}</span>
        ${carousel}
      </div>
      <h2 class="t-gr" lang="el"><button type="button" class="open" aria-haspopup="dialog">${esc(b.title_gr)}</button></h2>
      ${b.title_en ? `<p class="t-en" lang="en">${esc(b.title_en)}</p>` : ''}
      <p class="meta">${esc(b.author)}, ${esc(b.year)}</p>
      <p class="cats">${b.categories.map(esc).join(' · ')}</p>
    </li>`;
  }

  function render() {
    // Most recently read first; ties keep books.json order (later entries first).
    const list = [...state.books].sort((a, b) => b._key - a._key || b._idx - a._idx);
    grid.innerHTML = list.map(cardHTML).join('');
    wireImageFallbacks(grid);
    grid.querySelectorAll('.track').forEach(wireCarousel);
    $('#empty').hidden = list.length > 0;
  }

  // Keep dots and arrows in sync with the visible slide.
  function wireCarousel(track) {
    const media = track.parentElement;
    const dots = media.querySelectorAll('.dots span');
    if (!dots.length) return;
    const prev = media.querySelector('.prev');
    const next = media.querySelector('.next');
    let raf = 0;
    track.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const idx = Math.round(track.scrollLeft / track.clientWidth);
        dots.forEach((d, k) => d.classList.toggle('on', k === idx));
        prev.hidden = idx === 0;
        next.hidden = idx === dots.length - 1;
      });
    }, { passive: true });
  }

  function renderHeader() {
    const total = state.books.length;
    $('#subtitle').innerHTML = `<span lang="el">Η βιβλιοθήκη μου</span> · ${total} ${total === 1 ? 'book' : 'books'}`;
  }

  // ---------- detail sheet ----------
  function detailHTML(b) {
    const hasEn = b.english_edition && b.cover_en;
    const fig = (src, alt, label, lang) => `<figure>
        <div class="frame">${coverImg(b, src, alt, true)}</div>
        <figcaption lang="${lang}">${label}</figcaption>
      </figure>`;
    const covers = hasEn
      ? `<div class="d-covers">
          ${fig(b.cover_gr, `Greek cover of ${b.title_gr}`, 'Ελληνική έκδοση', 'el')}
          ${fig(b.cover_en, `English cover of ${b.title_en}`, 'English edition', 'en')}
        </div>`
      : `<div class="d-covers single">
          ${fig(b.cover_gr, `Greek cover of ${b.title_gr}`, b.english_edition ? 'Ελληνική έκδοση' : 'Ελληνική έκδοση · Greek edition only', 'el')}
        </div>`;
    const desc = b.description && b.description !== 'TODO'
      ? `<hr><p class="d-desc">${esc(b.description)}</p>` : '';
    return `${covers}
      <h2 id="detail-title" class="d-title" lang="el">${esc(b.title_gr)}</h2>
      ${b.title_en ? `<p class="d-sub" lang="en">${esc(b.title_en)}</p>` : ''}
      <p class="d-sub">${esc(b.author)}${b.author_gr && b.author_gr !== b.author ? ` · <span lang="el">${esc(b.author_gr)}</span>` : ''}</p>
      <hr>
      <p class="d-sub">${esc(seasonText(b))}</p>
      <p class="d-sub">${b.categories.map(esc).join(' · ')}</p>
      ${desc}`;
  }

  function openDetail(id, trigger) {
    const b = state.books.find((x) => x.id === id);
    if (!b) return;
    lastTrigger = trigger || null;
    $('#detail-content').innerHTML = detailHTML(b);
    wireImageFallbacks($('#detail-content'));
    sheet.scrollTop = 0;
    sheet.style.transform = '';
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add('open')));
    $('#close-detail').focus({ preventScroll: true });
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  }

  let closing = false;
  function closeDetail() {
    if (!dialog.open || closing) return;
    closing = true;
    dialog.classList.remove('open');
    sheet.style.transform = '';
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      dialog.close();
      closing = false;
      document.body.style.overflow = '';
      history.replaceState(null, '', location.pathname + location.search);
      if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus({ preventScroll: true });
    }, reduce ? 0 : 260);
  }

  // Swipe down to close (touch / pen on narrow screens)
  function wireSwipe() {
    let startY = 0, dy = 0, dragging = false;
    sheet.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || innerWidth >= 768) return;
      if (sheet.scrollTop > 0 || e.target.closest('.close-btn')) return;
      startY = e.clientY; dy = 0; dragging = true;
    });
    sheet.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dy = e.clientY - startY;
      if (dy > 0) {
        sheet.classList.add('dragging');
        sheet.style.transform = `translateY(${dy}px)`;
      }
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove('dragging');
      if (dy > 90) closeDetail();
      else sheet.style.transform = '';
    };
    sheet.addEventListener('pointerup', end);
    sheet.addEventListener('pointercancel', end);
    // Prevent the page behind from pulling while dragging the sheet down from the top.
    sheet.addEventListener('touchmove', (e) => { if (dragging && dy > 0) e.preventDefault(); }, { passive: false });
  }

  // ---------- events ----------
  function wireEvents() {
    grid.addEventListener('click', (e) => {
      const card = e.target.closest('.card');
      if (!card) return;
      const nav = e.target.closest('.nav');
      if (nav) {
        const track = card.querySelector('.track');
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        track.scrollBy({ left: (nav.classList.contains('next') ? 1 : -1) * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
        return;
      }
      openDetail(card.dataset.id, card.querySelector('.open'));
    });
    $('#close-detail').addEventListener('click', closeDetail);
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeDetail(); }); // Esc
    dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDetail(); }); // backdrop
    wireSwipe();
  }

  // ---------- boot ----------
  async function init() {
    try {
      const res = await fetch('books.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      const books = await res.json();
      state.books = books.map((b, i) => ({
        ...b,
        categories: b.categories || [],
        _idx: i,
        _key: readKey(b),
      }));
    } catch (err) {
      grid.innerHTML = '';
      $('#empty').hidden = false;
      $('#empty').textContent = location.protocol === 'file:'
        ? 'Could not load books.json — browsers block this when opening the file directly. Run a local server (see README) or view the hosted site.'
        : 'Could not load books.json.';
      return;
    }
    renderHeader();
    wireEvents();
    render();
    const openFromHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (id && !dialog.open) openDetail(id);
    };
    window.addEventListener('hashchange', openFromHash);
    openFromHash();
  }

  init();
})();
