const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const { makePlan } = require('./planner');

const authRoutes = require('./auth');
const { auth } = require('./middleware');

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 4000,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'test',
  ssl: {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: true,
  },
  dateStrings: true,
  decimalNumbers: true,
  allowPublicKeyRetrieval: true
});

const app = express();

// --- THIS IS THE FIX ---
// Explicitly allow your live Vercel site and localhost
app.use(cors({ 
  origin: ['https://study-planner-frontend-rho.vercel.app', 'http://localhost:3000'],
  credentials: true 
}));

app.use(express.json());

app.use('/api/auth', authRoutes);

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TIMEZONE || 'Europe/Riga' })
    .format(new Date());

class BadRequest extends Error {}

async function transaction(userId, work) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    await db.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const result = await work(db);
    await db.commit();
    return result;
  } catch (err) {
    await db.rollback();
    throw err;
  } finally {
    db.release();
  }
}

async function getTasks(db, userId) {
  const [rows] = await db.query(
    `SELECT t.*, COALESCE(SUM(CASE WHEN s.status = 'done' THEN s.hours END), 0) AS studied
       FROM tasks t LEFT JOIN sessions s ON s.task_id = t.id
      WHERE t.user_id = ?
      GROUP BY t.id
      ORDER BY t.due_date, t.id`,
    [userId]
  );
  return rows.map((t) => ({
    ...t,
    completed: Boolean(t.completed),
    remaining: t.completed ? 0 : Math.max(0, t.est_hours - t.studied),
  }));
}

async function getFreeHours(db, userId) {
  const [[user]] = await db.query('SELECT free_hours FROM users WHERE id = ?', [userId]);
  if (!user) return [2, 2, 2, 2, 2, 2, 2]; 
  return JSON.parse(user.free_hours);
}

async function replan(db, userId) {
  const now = today();

  await db.query(
    `UPDATE sessions s JOIN tasks t ON t.id = s.task_id
        SET s.status = 'missed'
      WHERE t.user_id = ? AND s.status = 'planned' AND s.date < ?`,
    [userId, now]
  );
  await db.query(
    `DELETE s FROM sessions s JOIN tasks t ON t.id = s.task_id
      WHERE t.user_id = ? AND s.status = 'planned'`,
    [userId]
  );

  const [[used]] = await db.query(
    `SELECT COALESCE(SUM(s.hours), 0) AS hours
       FROM sessions s JOIN tasks t ON t.id = s.task_id
      WHERE t.user_id = ? AND s.date = ?`,
    [userId, now]
  );

  const { sessions } = makePlan(await getTasks(db, userId), await getFreeHours(db, userId), now, used.hours);
  if (sessions.length) {
    await db.query('INSERT INTO sessions (task_id, date, hours) VALUES ?', [
      sessions.map((s) => [s.task_id, s.date, s.hours]),
    ]);
  }
}

async function getState(db, userId) {
  const tasks = await getTasks(db, userId);
  const [sessions] = await db.query(
    `SELECT s.*, t.title, t.course, t.type
       FROM sessions s JOIN tasks t ON t.id = s.task_id
      WHERE t.user_id = ?
      ORDER BY s.date, t.due_date, s.id`,
    [userId]
  );

  const warnings = [];
  for (const t of tasks) {
    const planned = sessions
      .filter((s) => s.task_id === t.id && s.status === 'planned')
      .reduce((sum, s) => sum + s.hours, 0);
    const missing = t.remaining - planned;
    if (missing > 0) {
      warnings.push({ task_id: t.id, title: t.title, due_date: t.due_date, hours: missing });
    }
  }

  return { today: today(), freeHours: await getFreeHours(db, userId), tasks, sessions, warnings };
}

function readTask(body = {}) {
  const course = String(body.course || '').trim();
  const title = String(body.title || '').trim();
  const { type, due_date } = body;
  const est_hours = Number(body.est_hours);

  if (!course || course.length > 100) throw new BadRequest('Course is required (max 100 characters).');
  if (!title || title.length > 150) throw new BadRequest('Title is required (max 150 characters).');
  if (!['assignment', 'exam'].includes(type)) throw new BadRequest('Type must be assignment or exam.');
  const d = new Date(due_date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due_date) || isNaN(d) || d.toISOString().slice(0, 10) !== due_date) {
    throw new BadRequest('Due date is not valid.');
  }
  if (!(est_hours >= 0.5 && est_hours <= 200 && Number.isInteger(est_hours * 2))) {
    throw new BadRequest('Hours must be 0.5 to 200, in steps of 0.5.');
  }
  return { course, type, title, due_date, est_hours };
}

const change = (work) => async (req, res) => {
  const userId = req.user.userId;
  const state = await transaction(userId, async (db) => {
    await work(db, req, userId);
    await replan(db, userId);
    return getState(db, userId);
  });
  res.json(state);
};

const found = (result) => {
  if (!result.affectedRows) throw new BadRequest('Not found.');
};

app.get('/api/plan', auth, async (req, res) => {
  const userId = req.user.userId;
  const state = await transaction(userId, async (db) => {
    const [[late]] = await db.query(
      `SELECT COUNT(*) AS n FROM sessions s JOIN tasks t ON t.id = s.task_id
        WHERE t.user_id = ? AND s.status = 'planned' AND s.date < ?`,
      [userId, today()]
    );
    if (late.n) await replan(db, userId);
    return getState(db, userId);
  });
  res.json(state);
});

app.post('/api/tasks', auth, change(async (db, req, userId) => {
  await db.query('INSERT INTO tasks SET ?', [{ ...readTask(req.body), user_id: userId }]);
}));

app.put('/api/tasks/:id', auth, change(async (db, req, userId) => {
  const [r] = await db.query('UPDATE tasks SET ? WHERE id = ? AND user_id = ?', [
    readTask(req.body), req.params.id, userId,
  ]);
  found(r);
}));

app.patch('/api/tasks/:id', auth, change(async (db, req, userId) => {
  const [r] = await db.query('UPDATE tasks SET completed = ? WHERE id = ? AND user_id = ?', [
    Boolean(req.body?.completed), req.params.id, userId,
  ]);
  found(r);
}));

app.delete('/api/tasks/:id', auth, change(async (db, req, userId) => {
  const [r] = await db.query('DELETE FROM tasks WHERE id = ? AND user_id = ?', [req.params.id, userId]);
  found(r);
}));

app.patch('/api/sessions/:id', auth, change(async (db, req, userId) => {
  const { status, hours } = req.body || {};
  const [[session]] = await db.query(
    `SELECT s.* FROM sessions s JOIN tasks t ON t.id = s.task_id WHERE s.id = ? AND t.user_id = ?`,
    [req.params.id, userId]
  );
  if (!session) throw new BadRequest('Session not found. Reload the page.');
  if (!['done', 'missed'].includes(status)) throw new BadRequest('Status must be done or missed.');
  if (status === 'missed' && session.date > today()) {
    throw new BadRequest('A future session cannot be missed yet.');
  }
  let real = session.hours;
  if (status === 'done' && hours !== undefined) {
    real = Number(hours);
    if (!(real >= 0.5 && real <= 12 && Number.isInteger(real * 2))) {
      throw new BadRequest('Hours studied must be 0.5 to 12, in steps of 0.5.');
    }
  }
  const date = session.date > today() ? today() : session.date;
  await db.query('UPDATE sessions SET status = ?, hours = ?, date = ? WHERE id = ?', [
    status, real, date, session.id,
  ]);
}));

app.put('/api/free-hours', auth, change(async (db, req, userId) => {
  const list = req.body?.freeHours;
  const ok = Array.isArray(list) && list.length === 7 &&
    list.every((h) => typeof h === 'number' && h >= 0 && h <= 12 && Number.isInteger(h * 2));
  if (!ok) throw new BadRequest('Free hours must be 7 numbers from 0 to 12, in steps of 0.5.');
  await db.query('UPDATE users SET free_hours = ? WHERE id = ?', [JSON.stringify(list), userId]);
}));

app.use((err, req, res, next) => {
  if (err instanceof BadRequest) return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(err.status || 500).json({ error: 'Something went wrong on the server.' });
});

module.exports = app;