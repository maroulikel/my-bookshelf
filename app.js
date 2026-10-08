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

  // When I read the book (not when it was published), e.g. "🍂 Read in Autumn 2023".
  function readText(b) {
    const s = SEASONS[b.season];
    if (b.season_label) return `${s ? s.emoji : '📖'} Read in ${b.season_label}`;
    if (!s) return `📖 Read in ${b.year}`;
    return `${s.emoji} Read in ${s.label} ${b.year}`;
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
    // English cover sits behind the Greek one; on hover the Greek cover slides away to reveal it.
    // Eager for the first rows (like the Greek covers) so the reveal never shows an empty space.
    const en = hasEn ? `<div class="cover en">${coverImg(b, b.cover_en, `English cover of ${b.title_en}`, i < 10)}</div>` : '';
    const grOnly = !b.english_edition ? '<span class="gr-only">Greek edition only</span>' : '';
    return `<li class="card" data-id="${esc(b.id)}">
      <div class="media${hasEn ? ' stack' : ''}">
        ${en}
        <div class="cover gr">${coverImg(b, b.cover_gr, `Greek cover of ${b.title_gr}`, i < 10)}</div>
        ${grOnly}
      </div>
      <h2 class="t-gr" lang="el"><button type="button" class="open" aria-haspopup="dialog">${esc(b.title_gr)}</button></h2>
      ${b.title_en ? `<p class="t-en" lang="en">${esc(b.title_en)}</p>` : ''}
      <p class="meta">${esc(b.author)}</p>
      <p class="cats">${b.categories.map(esc).join(' · ')}</p>
    </li>`;
  }

  function render() {
    // Most recently read first; ties keep books.json order (later entries first).
    const list = [...state.books].sort((a, b) => b._key - a._key || b._idx - a._idx);
    grid.innerHTML = list.map(cardHTML).join('');
    wireImageFallbacks(grid);
    grid.querySelectorAll('.gr-only').forEach(adaptLabel);
    grid.querySelectorAll('.media.stack').forEach(wireCoverSwap);
    $('#empty').hidden = list.length > 0;
  }

  // Hover: the English cover slides out to the right from behind the Greek one, switches to
  // the front at its furthest point, and slides back to land on top; the Greek cover recedes.
  // One Web Animation per cover, played forwards on mouse-in and backwards on mouse-out, so an
  // interruption reverses smoothly from the current point instead of restarting.
  const SWAP_MS = 600;
  const SWAP_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const canHover = matchMedia('(hover: hover)');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function wireCoverSwap(media) {
    const card = media.closest('.card');
    const en = media.querySelector('.cover.en');
    const gr = media.querySelector('.cover.gr');
    if (!en || !gr || !en.animate) return;
    const css = getComputedStyle(document.documentElement);
    const rest = css.getPropertyValue('--book-shadow').trim();
    const lifted = css.getPropertyValue('--book-shadow-hover').trim();
    let anims = null;

    const build = () => {
      const opts = { duration: SWAP_MS, fill: 'both' };
      anims = [
        en.animate([
          { offset: 0,   transform: 'translateX(0) rotate(0deg)',   zIndex: 1, boxShadow: rest, easing: SWAP_EASE },
          { offset: 0.5, transform: 'translateX(55%) rotate(2deg)', zIndex: 1, boxShadow: lifted },
          // Same offset twice: the cover moves to the front exactly at its furthest point.
          { offset: 0.5, transform: 'translateX(55%) rotate(2deg)', zIndex: 3, boxShadow: lifted, easing: SWAP_EASE },
          { offset: 1,   transform: 'translateX(0) rotate(0deg)',   zIndex: 3, boxShadow: lifted },
        ], opts),
        gr.animate([
          { transform: 'translateX(0) scale(1)', boxShadow: rest },
          { transform: 'translateX(-4%) scale(0.96)', boxShadow: '2px 6px 14px rgba(0, 0, 0, .3)' },
        ], { ...opts, easing: SWAP_EASE }),
      ];
      anims.forEach((a) => a.pause());
      anims[0].addEventListener('finish', () => {
        // Back at rest after a mouse-out: let the card drop back to its normal stacking level.
        if (anims[0].playbackRate < 0) card.classList.remove('is-animating');
      });
    };

    const play = (dir) => {
      if (!anims) build();
      card.classList.add('is-animating');
      anims.forEach((a) => {
        // Mid-flight: just turn it round; the animation carries on from where it is.
        if (a.playState === 'running') { a.playbackRate = dir; return; }
        // Paused or finished: only play if there is somewhere to go. Calling play() at the
        // end we're heading for would "auto-rewind" to the opposite end and make the covers jump.
        const t = a.currentTime || 0;
        if ((dir < 0 && t <= 0) || (dir > 0 && t >= SWAP_MS)) return;
        a.playbackRate = dir;
        a.play();
      });
      if (dir < 0 && (anims[0].currentTime || 0) <= 0 && anims[0].playState !== 'running') card.classList.remove('is-animating');
    };

    card.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || !canHover.matches || reduceMotion.matches) return;
      play(1);
    });
    card.addEventListener('pointerleave', (e) => {
      if (!anims || e.pointerType !== 'mouse') return;
      play(-1);
    });
  }

  // White glass text disappears on very light covers (e.g. «Ημιτελείς"), so measure the
  // cover behind the "Greek edition only" label and switch to dark text when it's light.
  function adaptLabel(label) {
    const img = label.parentElement.querySelector('.cover.gr img');
    if (!img) return;
    const check = () => {
      try {
        const w = img.naturalWidth, h = img.naturalHeight;
        const c = document.createElement('canvas');
        c.width = 24; c.height = 8;
        // bottom-left area of the cover, where the label sits
        c.getContext('2d').drawImage(img, 0, h * 0.86, w * 0.6, h * 0.12, 0, 0, 24, 8);
        const d = c.getContext('2d').getImageData(0, 0, 24, 8).data;
        let sum = 0;
        for (let k = 0; k < d.length; k += 4) sum += 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
        label.classList.toggle('on-light', sum / (d.length / 4) > 170);
      } catch (e) { /* unreadable image: keep the default white text */ }
    };
    if (img.complete && img.naturalWidth) check();
    else img.addEventListener('load', check, { once: true });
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
      <p class="d-sub d-read">${esc(readText(b))}</p>
      <hr>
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
