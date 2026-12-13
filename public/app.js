const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stars = n => { n = Math.round(n || 0); return '★'.repeat(n) + '☆'.repeat(5 - n); };
const STATUSES = ['want to play', 'playing', 'completed'];
let ME = { id: null };
let reload = () => {};

async function api(url, method = 'GET', body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/api/login')) {
    location.href = 'login.html?next=' + encodeURIComponent(location.pathname + location.search);
    throw new Error('Please log in');
  }
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ---------- sidebar ----------
function buildSidebar() {
  const here = location.pathname.split('/').pop() || 'index.html';
  const pages = [
    ['index.html', 'gameDen', '🏠'],
    [ME.id ? `profile.html?id=${ME.id}` : 'login.html', 'My Games', '🎮'],
    ['users.html', 'Players', '👥'], ['leaderboard.html', 'Leaderboard', '🏆'],
    ['support.html', 'Support Us', '💜'], ['contact.html', 'Contact Us', '✉️'],
  ];
  const q = new URLSearchParams(location.search).get('q') || '';
  const sb = $('#sidebar');
  sb.innerHTML = `<button id="toggle" aria-label="Toggle menu">☰</button>
    <form id="sbSearch" action="index.html" role="search"><input name="q" value="${esc(q)}" placeholder="Search games…" aria-label="Search games" autocomplete="off"></form>
    <button class="sbIcon" id="sbIcon" aria-label="Search">🔍</button>
    <nav>${pages.map(([href, name, ico]) =>
      `<a href="${href}" class="${href.split('?')[0] === here ? 'active' : ''}"><span class="ico">${ico}</span><span class="label">${name}</span></a>`).join('')}</nav>
    <div class="sbFoot label">${ME.id
      ? `Signed in as <b>${esc(ME.username)}</b><br><button class="ghost" id="logout">Log out</button>`
      : '<a href="login.html">Log in / Sign up</a>'}</div>`;
  if (localStorage.getItem('sbCollapsed') === '1') sb.classList.add('collapsed');
  const setCollapsed = c => { sb.classList.toggle('collapsed', c); localStorage.setItem('sbCollapsed', c ? '1' : '0'); };
  $('#toggle').onclick = () => setCollapsed(!sb.classList.contains('collapsed'));
  $('#sbIcon').onclick = () => { setCollapsed(false); $('#sbSearch input').focus(); };
  if ($('#logout')) $('#logout').onclick = async () => { await api('/api/logout', 'POST'); location.href = 'index.html'; };
}

// ---------- cards ----------
const cover = g => `<div class="cover">${g.cover_url
  ? `<img src="${esc(g.cover_url)}" alt="${esc(g.title)} cover" onerror="this.replaceWith(document.createTextNode(this.alt.replace(' cover','')))">`
  : esc(g.title)}</div>`;

function card(g, mode = '') { // mode: '' (home) | 'own' | 'other'
  const avg = Number(g.avg_rating) || 0;
  return `<div class="card">${cover(g)}<div class="info">
    <h3><a href="game.html?id=${g.id}">${esc(g.title)}</a></h3>
    <div class="credit"><b>Created by:</b> ${esc(g.creators)}</div>
    ${g.publisher ? `<div class="credit"><b>Publisher:</b> ${esc(g.publisher)}</div>` : ''}
    <div class="score"><span class="stars" title="${avg} out of 5">${stars(avg)}</span> ${avg ? avg.toFixed(1) : '–'} · ${g.reviews} rating${g.reviews == 1 ? '' : 's'} · ${g.score} pts</div>
    <p style="margin:0;font-size:.9rem">${esc(g.description)}</p>
    <div class="actions">
      <button data-act="rate" data-id="${g.id}" data-title="${esc(g.title)}">★ Rate</button>
      ${mode === 'own'
        ? `<button class="ghost" data-act="remove" data-id="${g.id}">Remove</button>`
        : `<button class="ghost" data-act="add" data-id="${g.id}">+ My Games</button>`}
    </div>
    ${mode === 'own'
      ? `<select data-act="status" data-id="${g.id}" aria-label="Status">${STATUSES.map(s => `<option ${s === g.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`
      : mode === 'other' ? `<div class="credit">Status: ${esc(g.status)}</div>` : ''}
  </div></div>`;
}

document.addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const { act, id, title } = b.dataset;
  try {
    if (act === 'rate') return openRate(id, title);
    if (act === 'add') { await api('/api/mygames', 'POST', { game_id: id }); b.textContent = '✓ Added'; }
    if (act === 'remove') { await api('/api/mygames/' + id, 'DELETE'); reload(); }
  } catch (err) { if (err.message !== 'Please log in') alert(err.message); }
});
document.addEventListener('change', async e => {
  const s = e.target.closest('select[data-act="status"]'); if (!s) return;
  try { await api('/api/mygames', 'POST', { game_id: s.dataset.id, status: s.value }); } catch (err) { alert(err.message); }
});

// ---------- 5-star rating dialog ----------
let picked = 0;
const paint = v => document.querySelectorAll('#starPick span').forEach(s => s.textContent = +s.dataset.n <= v ? '★' : '☆');
function openRate(id, title) {
  if (!ME.id) { location.href = 'login.html?next=' + encodeURIComponent(location.pathname + location.search); return; }
  picked = 0; paint(0); $('#rvForm').reset();
  $('#rvTitle').textContent = 'Rate ' + title;
  $('#rvForm').dataset.id = id;
  $('#rvDialog').showModal();
}
function setupRateDialog() {
  document.body.insertAdjacentHTML('beforeend', `<dialog id="rvDialog"><form id="rvForm" method="dialog">
    <h2 id="rvTitle"></h2>
    <label>Your rating</label>
    <div id="starPick" class="stars pick" role="radiogroup" aria-label="Star rating">${[1,2,3,4,5].map(n => `<span data-n="${n}" role="radio" aria-label="${n} star${n > 1 ? 's' : ''}">☆</span>`).join('')}</div>
    <label>Comments (optional)</label><textarea name="body" rows="3"></textarea>
    <div class="actions"><button>Submit</button><button type="button" class="ghost" id="rvCancel">Cancel</button></div>
  </form></dialog>`);
  const pick = $('#starPick');
  pick.onmouseover = e => { const s = e.target.closest('span'); if (s) paint(+s.dataset.n); };
  pick.onmouseleave = () => paint(picked);
  pick.onclick = e => { const s = e.target.closest('span'); if (s) { picked = +s.dataset.n; paint(picked); } };
  $('#rvCancel').onclick = () => $('#rvDialog').close();
  $('#rvForm').onsubmit = async e => {
    e.preventDefault();
    if (!picked) return alert('Pick 1 to 5 stars first');
    try {
      await api('/api/reviews', 'POST', { game_id: e.target.dataset.id, rating: picked, body: e.target.body.value });
      $('#rvDialog').close(); reload();
    } catch (err) { alert(err.message); }
  };
}

// ---------- pages ----------
async function loadHome() {
  const q = new URLSearchParams(location.search).get('q');
  const games = await api('/api/games' + (q ? '?q=' + encodeURIComponent(q) : ''));
  $('#gamesTitle').textContent = q ? `Results for "${q}"` : 'Games';
  $('#games').innerHTML = games.map(g => card(g)).join('') || '<p>No games found.</p>';
}
async function loadProfile() {
  const id = new URLSearchParams(location.search).get('id');
  if (!id) { location.href = ME.id ? 'profile.html?id=' + ME.id : 'login.html'; return; }
  try {
    const { user, games } = await api('/api/users/' + encodeURIComponent(id) + '/games');
    const own = ME.id === user.id;
    $('#ptitle').textContent = user.username + "'s Games";
    $('#pnote').textContent = own ? 'Only you can change this list.' : 'This list is public. Only its owner can change it.';
    $('#mine').innerHTML = games.map(g => card(g, own ? 'own' : 'other')).join('') ||
      `<p>${own ? 'Your list is empty. Add games from the gameDen page.' : 'No games on this list yet.'}</p>`;
  } catch (err) { $('#ptitle').textContent = 'User not found'; }
}
async function loadGame() {
  const id = new URLSearchParams(location.search).get('id');
  try {
    const [g, revs] = await Promise.all([
      api('/api/games/' + encodeURIComponent(id)),
      api('/api/games/' + encodeURIComponent(id) + '/reviews'),
    ]);
    document.title = g.title + ' | gameDen';
    const avg = Number(g.avg_rating) || 0;
    const bars = [5, 4, 3, 2, 1].map(n => {
      const c = revs.filter(r => r.rating === n).length;
      const pct = revs.length ? Math.round(c / revs.length * 100) : 0;
      return `<div class="bar"><span>${n} ★</span><div class="track"><div class="fill" style="width:${pct}%"></div></div><span>${c}</span></div>`;
    }).join('');
    $('#game').innerHTML = `<div class="gamehead">
      <div class="gcover">${cover(g)}</div>
      <div class="ginfo">
        <h1 style="text-align:left">${esc(g.title)}</h1>
        <div class="credit"><b>Created by:</b> ${esc(g.creators)}</div>
        ${g.publisher ? `<div class="credit"><b>Publisher:</b> ${esc(g.publisher)}</div>` : ''}
        <p>${esc(g.description)}</p>
        <div class="score big"><span class="stars">${stars(avg)}</span> ${avg ? avg.toFixed(1) : '–'} / 5 · ${g.reviews} rating${g.reviews == 1 ? '' : 's'} · ${g.score} pts</div>
        <div class="bars">${bars}</div>
        <div class="actions">
          <button data-act="rate" data-id="${g.id}" data-title="${esc(g.title)}">★ Rate / Review</button>
          <button class="ghost" data-act="add" data-id="${g.id}">+ My Games</button>
        </div>
      </div></div>`;
    $('#reviews').innerHTML = revs.map(r => `<div class="review">
      <div><a href="profile.html?id=${r.user_id}"><b>${esc(r.username)}</b></a> <span class="stars">${stars(r.rating)}</span>
      <small>${new Date(r.created_at).toLocaleDateString()}</small></div>
      ${r.body ? `<p>${esc(r.body)}</p>` : ''}</div>`).join('') || '<p>No reviews yet. Be the first!</p>';
  } catch (err) { $('#game').innerHTML = '<h1>Game not found</h1>'; $('#reviews').innerHTML = ''; }
}
async function loadUsers() {
  const users = await api('/api/users');
  $('#users').innerHTML = users.map(u => `<a class="card player" href="profile.html?id=${u.id}"><b>${esc(u.username)}</b><span>${u.games} game${u.games == 1 ? '' : 's'}</span></a>`).join('') || '<p>No players yet.</p>';
}
async function loadBoard() {
  const games = await api('/api/leaderboard');
  let i = 0, html = '';
  for (const n of [1, 2, 3, 4]) {
    const row = games.slice(i, i + n); if (!row.length) break;
    html += '<div class="prow">' + row.map((g, k) => `<div class="tile"><a class="art" href="game.html?id=${g.id}">${cover(g)}<span class="rank${i + k === 0 ? ' top' : ''}">${i + k + 1}</span></a>
      <div class="t"><a href="game.html?id=${g.id}">${esc(g.title)}</a><br><span class="stars">${stars(g.avg_rating)}</span><br><span class="credit">${g.score} pts</span></div></div>`).join('') + '</div>';
    i += n;
  }
  $('#pyramid').innerHTML = html || '<p>No ratings yet.</p>';
}
function bindForm(id, url, okMsg, after) {
  $(id).onsubmit = async e => {
    e.preventDefault();
    try { await api(url, 'POST', Object.fromEntries(new FormData(e.target))); e.target.reset(); $(id + 'Msg').textContent = okMsg; after && after(); }
    catch (err) { $(id + 'Msg').textContent = err.message; }
  };
}
function bindAuth(id, url) {
  $(id).onsubmit = async e => {
    e.preventDefault();
    try {
      await api(url, 'POST', Object.fromEntries(new FormData(e.target)));
      const next = new URLSearchParams(location.search).get('next');
      location.href = next && /^\/(?!\/)/.test(next) ? next : 'index.html';
    } catch (err) { $('#authMsg').textContent = err.message; }
  };
}

(async () => {
  try { ME = await api('/api/me'); } catch {}
  buildSidebar();
  const page = document.body.dataset.page;
  if (page === 'home') {
    reload = loadHome; setupRateDialog(); loadHome();
    if (ME.id) bindForm('#addGame', '/api/games', 'Game added. Thanks for crediting its creators!', loadHome);
    else $('#addGame').outerHTML = '<p><a href="login.html">Log in</a> to add games and rate them.</p>';
  }
  if (page === 'profile') { reload = loadProfile; setupRateDialog(); loadProfile(); }
  if (page === 'game') { reload = loadGame; setupRateDialog(); loadGame(); }
  if (page === 'users') loadUsers();
  if (page === 'board') loadBoard();
  if (page === 'contact') bindForm('#contactForm', '/api/contact', 'Message sent. Thank you!');
  if (page === 'login') {
    if (ME.id) $('#authMsg').textContent = `You're already signed in as ${ME.username}.`;
    bindAuth('#loginForm', '/api/login'); bindAuth('#regForm', '/api/register');
  }
})();
