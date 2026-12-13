const express = require('express');
const mysql = require('mysql2/promise');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
app.disable('x-powered-by');
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 },
}));
app.use(express.static(path.join(__dirname, 'public')));

const db = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || 'whilemyGuitargentlyweeps67',
  database: process.env.DB_NAME || 'gameden',
});

const h = fn => (req, res) => fn(req, res).catch(e => {
  console.error(e);
  res.status(500).json({ error: 'Server error' });
});
// the logged-in user comes ONLY from the server-side session, never from the request body
const auth = (req, res, next) =>
  req.session.userId ? next() : res.status(401).json({ error: 'Please log in first' });

const scored = (where = '') => `SELECT g.*, COALESCE(SUM(r.rating),0) AS score, COUNT(r.id) AS reviews,
  ROUND(AVG(r.rating),1) AS avg_rating FROM games g LEFT JOIN reviews r ON r.game_id = g.id ${where} GROUP BY g.id`;

// ---------- accounts ----------
const startSession = (req, res, u, code = 200) =>
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Server error' });
    req.session.userId = u.id;
    req.session.username = u.username;
    res.status(code).json({ id: u.id, username: u.username });
  });

app.post('/api/register', h(async (req, res) => {
  const { username, password } = req.body;
  if (!/^[A-Za-z0-9_]{3,30}$/.test(username || '')) return res.status(400).json({ error: 'Username: 3-30 letters, numbers or underscores' });
  if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  const hash = await bcrypt.hash(password, 10);
  try {
    const [r] = await db.query('INSERT INTO users (username, password_hash) VALUES (?,?)', [username, hash]);
    startSession(req, res, { id: r.insertId, username }, 201);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That username is taken' });
    throw e;
  }
}));

app.post('/api/login', h(async (req, res) => {
  const { username, password } = req.body;
  const [rows] = await db.query('SELECT id, username, password_hash FROM users WHERE username=?', [String(username || '')]);
  const u = rows[0];
  const ok = u && u.password_hash.startsWith('$2') && await bcrypt.compare(String(password || ''), u.password_hash);
  if (!ok) return res.status(400).json({ error: 'Invalid username or password' });
  startSession(req, res, u);
}));

app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/me', (req, res) => res.json({ id: req.session.userId || null, username: req.session.username || null }));

// ---------- games (public to read) ----------
app.get('/api/games', h(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
  const [rows] = await db.query(
    scored(q ? 'WHERE g.title LIKE ? OR g.creators LIKE ?' : '') + ' ORDER BY g.id DESC', q ? [like, like] : []);
  res.json(rows);
}));

app.get('/api/games/:id', h(async (req, res) => {
  const [rows] = await db.query(scored('WHERE g.id=?'), [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Game not found' });
  res.json(rows[0]);
}));

app.get('/api/games/:id/reviews', h(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.rating, r.body, r.created_at, u.id AS user_id, u.username
     FROM reviews r JOIN users u ON u.id = r.user_id
     WHERE r.game_id=? ORDER BY r.created_at DESC`, [req.params.id]);
  res.json(rows);
}));

app.get('/api/leaderboard', h(async (req, res) => {
  const [rows] = await db.query(scored() + ' ORDER BY score DESC, COUNT(r.id) DESC, g.title LIMIT 10');
  res.json(rows);
}));

app.post('/api/games', auth, h(async (req, res) => {
  const { title, creators, publisher, cover_url, description } = req.body;
  if (!title || !creators) return res.status(400).json({ error: 'Title and creator credits are required' });
  const [r] = await db.query(
    'INSERT INTO games (title, creators, publisher, cover_url, description) VALUES (?,?,?,?,?)',
    [title, creators, publisher || null, cover_url || null, description || null]);
  res.status(201).json({ id: r.insertId });
}));

// ---------- ratings: 1-5 stars, one per user per game ----------
app.post('/api/reviews', auth, h(async (req, res) => {
  const { game_id, rating, body } = req.body;
  const n = Number(rating);
  if (!game_id || !Number.isInteger(n) || n < 1 || n > 5) return res.status(400).json({ error: 'Choose 1 to 5 stars' });
  // save the review and add the game to the reviewer's list in one transaction
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO reviews (game_id, user_id, rating, body) VALUES (?,?,?,?)
       ON DUPLICATE KEY UPDATE rating=VALUES(rating), body=VALUES(body)`,
      [game_id, req.session.userId, n, body || null]);
    // new entries start as 'completed'; if the game is already listed, its status is left alone
    await conn.query(
      `INSERT INTO my_games (user_id, game_id, status) VALUES (?,?, 'completed')
       ON DUPLICATE KEY UPDATE status=status`,
      [req.session.userId, game_id]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  res.status(201).json({ ok: true });
}));

// ---------- users & lists ----------
app.get('/api/users', h(async (req, res) => {
  const [rows] = await db.query(
    `SELECT u.id, u.username, COUNT(m.game_id) AS games FROM users u
     LEFT JOIN my_games m ON m.user_id = u.id WHERE u.password_hash LIKE '$2%'
     GROUP BY u.id ORDER BY u.username`);
  res.json(rows);
}));

// anyone can VIEW a list
app.get('/api/users/:id/games', h(async (req, res) => {
  const [u] = await db.query('SELECT id, username FROM users WHERE id=?', [req.params.id]);
  if (!u.length) return res.status(404).json({ error: 'User not found' });
  const [games] = await db.query(
    `SELECT s.*, m.status FROM (${scored()}) s JOIN my_games m ON m.game_id = s.id
     WHERE m.user_id=? ORDER BY s.title`, [req.params.id]);
  res.json({ user: u[0], games });
}));

// only the logged-in owner can CHANGE a list (user id comes from the session)
const STATUSES = ['want to play', 'playing', 'completed'];
app.post('/api/mygames', auth, h(async (req, res) => {
  const { game_id, status } = req.body;
  if (!game_id) return res.status(400).json({ error: 'game_id required' });
  if (status && !STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  await db.query(
    'INSERT INTO my_games (user_id, game_id, status) VALUES (?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)',
    [req.session.userId, game_id, status || 'want to play']);
  res.status(201).json({ ok: true });
}));

app.delete('/api/mygames/:gameId', auth, h(async (req, res) => {
  await db.query('DELETE FROM my_games WHERE user_id=? AND game_id=?', [req.session.userId, req.params.gameId]);
  res.json({ ok: true });
}));

app.post('/api/contact', h(async (req, res) => {
  const { name, email, message } = req.body;
  if (!name || !email || !message) return res.status(400).json({ error: 'All fields are required' });
  await db.query('INSERT INTO messages (name, email, message) VALUES (?,?,?)', [name, email, message]);
  res.status(201).json({ ok: true });
}));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`gameDen running at http://localhost:${PORT}`));
