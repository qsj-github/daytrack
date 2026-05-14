import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import { randomUUID } from 'crypto';
import { mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('FATAL: JWT_SECRET must be set in .env and >= 32 characters');
  process.exit(1);
}

const ADMIN_TOKEN = process.env.ADMIN_TOKEN;
if (!ADMIN_TOKEN || ADMIN_TOKEN.length < 32) {
  console.error('FATAL: ADMIN_TOKEN must be set in .env and >= 32 characters');
  process.exit(1);
}

const PORT = process.env.PORT || 3001;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
  : [];
const ADMIN_IPS = process.env.ADMIN_IPS
  ? process.env.ADMIN_IPS.split(',').map(s => s.trim())
  : [];

const app = express();

app.use(morgan('combined'));

app.use(cors({
  origin: ALLOWED_ORIGINS.length > 0
    ? ALLOWED_ORIGINS
    : (process.env.NODE_ENV !== 'production' ? true : false),
  credentials: true,
}));

app.use(express.json({ limit: '1mb' }));

const dataDir = join(__dirname, 'data');
if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });

const db = new Database(join(dataDir, 'server.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    nickname TEXT DEFAULT '',
    is_paid INTEGER DEFAULT 0,
    paid_until TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS practice_records (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    user_answer TEXT NOT NULL,
    correct_answer TEXT NOT NULL,
    is_correct INTEGER NOT NULL,
    subject TEXT NOT NULL,
    chapter TEXT,
    source TEXT NOT NULL,
    source_label TEXT,
    answered_at INTEGER NOT NULL,
    reviewed_count INTEGER DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS activation_codes (
    code TEXT PRIMARY KEY,
    is_used INTEGER DEFAULT 0,
    used_by TEXT,
    used_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_practice_user ON practice_records(user_id);
  CREATE INDEX IF NOT EXISTS idx_practice_answered ON practice_records(answered_at);
`);

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '请求过于频繁，请稍后再试' },
});

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '登录/注册尝试过于频繁，请 1 分钟后再试' },
});

const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: '管理操作过于频繁' },
});

app.use(globalLimiter);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录，请先登录' });
  }
  try {
    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
}

function adminMiddleware(req, res, next) {
  if (ADMIN_IPS.length > 0) {
    const clientIp = req.ip || req.socket.remoteAddress || '';
    const normalizedIp = clientIp.replace(/^::ffff:/, '');
    if (!ADMIN_IPS.includes(normalizedIp)) {
      console.warn(`[ADMIN] IP ${normalizedIp} attempted admin access`);
      return res.status(403).json({ error: '无权操作' });
    }
  }

  const header = req.headers.authorization;
  if (header !== `Bearer ${ADMIN_TOKEN}`) {
    const clientIp = req.ip || req.socket.remoteAddress || '';
    console.warn(`[ADMIN] Invalid token attempt from ${clientIp}`);
    return res.status(403).json({ error: '无权操作' });
  }
  next();
}

app.post('/api/auth/register', authLimiter, (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空' });
    }
    if (username.length < 2 || username.length > 20) {
      return res.status(400).json({ error: '用户名长度 2-20 个字符' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少 6 个字符' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      return res.status(409).json({ error: '用户名已存在' });
    }

    const id = randomUUID();
    const passwordHash = bcrypt.hashSync(password, 10);
    db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run(id, username, passwordHash);

    const token = jwt.sign({ id, username }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id, username, is_paid: false } });
  } catch (err) {
    console.error('[REGISTER]', err);
    res.status(500).json({ error: '注册失败' });
  }
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: '用户名和密码不能为空' });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: '用户名或密码错误' });
    }

    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, username: user.username, is_paid: !!user.is_paid } });
  } catch (err) {
    console.error('[LOGIN]', err);
    res.status(500).json({ error: '登录失败' });
  }
});

app.get('/api/auth/profile', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT id, username, nickname, is_paid, paid_until FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  res.json({ user: { ...user, is_paid: !!user.is_paid } });
});

app.post('/api/sync/practice', authMiddleware, (req, res) => {
  try {
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ error: '记录不能为空' });
    }

    const insert = db.prepare(`
      INSERT INTO practice_records
      (id, user_id, question_id, user_answer, correct_answer, is_correct,
       subject, chapter, source, source_label, answered_at, reviewed_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = db.transaction(() => {
      for (const r of records) {
        insert.run(
          r.id, req.user.id, r.questionId, r.userAnswer, r.correctAnswer,
          r.isCorrect ? 1 : 0, r.subject, r.chapter || null,
          r.source, r.sourceLabel || null, r.answeredAt, r.reviewedCount || 0
        );
      }
    });
    tx();

    res.json({ synced: records.length });
  } catch (err) {
    console.error('[SYNC]', err);
    res.status(500).json({ error: '同步失败' });
  }
});

app.get('/api/sync/practice', authMiddleware, (req, res) => {
  try {
    const since = req.query.since ? parseInt(req.query.since) : 0;
    const limit = Math.min(parseInt(req.query.limit) || 1000, 5000);

    const records = db.prepare(
      'SELECT * FROM practice_records WHERE user_id = ? AND answered_at > ? ORDER BY answered_at DESC LIMIT ?'
    ).all(req.user.id, since, limit);

    res.json({
      records: records.map(r => ({
        id: r.id,
        questionId: r.question_id,
        userAnswer: r.user_answer,
        correctAnswer: r.correct_answer,
        isCorrect: !!r.is_correct,
        subject: r.subject,
        chapter: r.chapter,
        source: r.source,
        sourceLabel: r.source_label,
        answeredAt: r.answered_at,
        reviewedCount: r.reviewed_count,
      }))
    });
  } catch (err) {
    console.error('[SYNC_GET]', err);
    res.status(500).json({ error: '获取记录失败' });
  }
});

app.post('/api/payment/activate', authMiddleware, (req, res) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: '激活码不能为空' });

    const record = db.prepare('SELECT * FROM activation_codes WHERE code = ?').get(code);
    if (!record) return res.status(404).json({ error: '激活码不存在' });
    if (record.is_used) return res.status(400).json({ error: '激活码已被使用' });

    const paidUntil = new Date();
    paidUntil.setFullYear(paidUntil.getFullYear() + 1);

    db.prepare('UPDATE activation_codes SET is_used = 1, used_by = ?, used_at = datetime(\'now\') WHERE code = ?').run(req.user.id, code);
    db.prepare('UPDATE users SET is_paid = 1, paid_until = ? WHERE id = ?').run(paidUntil.toISOString().split('T')[0], req.user.id);

    res.json({ success: true, paid_until: paidUntil.toISOString().split('T')[0] });
  } catch (err) {
    console.error('[ACTIVATE]', err);
    res.status(500).json({ error: '激活失败' });
  }
});

app.get('/api/payment/status', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT is_paid, paid_until FROM users WHERE id = ?').get(req.user.id);
  res.json({ is_paid: !!user?.is_paid, paid_until: user?.paid_until || null });
});

app.get('/api/admin/codes', adminLimiter, adminMiddleware, (req, res) => {
  try {
    const codes = db.prepare('SELECT * FROM activation_codes ORDER BY created_at DESC').all();
    res.json({ codes });
  } catch (err) {
    console.error('[ADMIN_CODES]', err);
    res.status(500).json({ error: '获取激活码失败' });
  }
});

app.post('/api/admin/codes/generate', adminLimiter, adminMiddleware, (req, res) => {
  try {
    const { count = 1 } = req.body;
    const batchSize = Math.min(Math.max(1, count), 100);
    const codes = [];
    const insert = db.prepare('INSERT INTO activation_codes (code) VALUES (?)');
    const tx = db.transaction(() => {
      for (let i = 0; i < batchSize; i++) {
        const code = 'DT-' + randomUUID().split('-').join('').substring(0, 12).toUpperCase();
        insert.run(code);
        codes.push(code);
      }
    });
    tx();
    const clientIp = req.ip || req.socket.remoteAddress || '';
    console.log(`[ADMIN] Generated ${batchSize} codes from ${clientIp}`);
    res.json({ codes });
  } catch (err) {
    console.error('[ADMIN_GENERATE]', err);
    res.status(500).json({ error: '生成激活码失败' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`DayTrack API running on port ${PORT}`);
});
