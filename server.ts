import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_IMAGE_LEN = 750_000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const ALLOWED_LANGS = ['ml', 'en', 'ar', 'fr', 'es', 'tr'] as const;
const ALLOWED_PLACEMENTS = ['homepage_banner', 'sidebar', 'category_sponsor'] as const;

type LangKey = (typeof ALLOWED_LANGS)[number];

interface SiteSettingsRow {
  siteTitle: string;
  editorName: string;
  editorEmail: string;
  contactEmail: string;
  contactPhone: string;
  defaultLang: LangKey;
}

const DEFAULT_SETTINGS: SiteSettingsRow = {
  siteTitle: 'NAYANAM',
  editorName: 'Sidra Editor',
  editorEmail: 'sidrafriends25@gmail.com',
  contactEmail: 'sidrafriends25@gmail.com',
  contactPhone: '+91 77367 09177',
  defaultLang: 'ml',
};

// --- SQLite Database Initialization ---
const dataDir = path.resolve(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
const dbPath = path.join(dataDir, 'nayanam.db');
const sqlite = new DatabaseSync(dbPath);
sqlite.exec('PRAGMA journal_mode = WAL;');

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS articles (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    category TEXT NOT NULL,
    cover_image TEXT NOT NULL DEFAULT '',
    image_caption_json TEXT NOT NULL DEFAULT '{}',
    author TEXT NOT NULL,
    published_date TEXT NOT NULL,
    published_at TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'published',
    reading_minutes INTEGER NOT NULL DEFAULT 1,
    views INTEGER NOT NULL DEFAULT 0,
    is_breaking INTEGER NOT NULL DEFAULT 0,
    is_featured INTEGER NOT NULL DEFAULT 0,
    title_json TEXT NOT NULL,
    excerpt_json TEXT NOT NULL,
    body_json TEXT NOT NULL,
    pull_quote_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS breaking (
    id TEXT PRIMARY KEY,
    article_slug TEXT NOT NULL DEFAULT '',
    text_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    image_url TEXT NOT NULL,
    category TEXT NOT NULL,
    album TEXT NOT NULL DEFAULT 'Editorial',
    date TEXT NOT NULL,
    photographer TEXT NOT NULL DEFAULT 'NAYANAM Desk',
    caption_json TEXT NOT NULL,
    location_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ads (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    position TEXT NOT NULL,
    sponsor TEXT NOT NULL,
    target_url TEXT NOT NULL DEFAULT '#/advertise',
    image_url TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS enquiries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    organization TEXT NOT NULL DEFAULT '',
    placement TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    created_at_label TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );
`);

// Seed default public site settings only if absent (never seeds fake news/photos/ads)
const existingSite = sqlite.prepare('SELECT value_json FROM settings WHERE key = ?').get('site');
if (!existingSite) {
  sqlite
    .prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)')
    .run('site', JSON.stringify(DEFAULT_SETTINGS));
}

// --- Validation & Security Helpers ---
function cleanStr(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function cleanId(value: unknown): string {
  const raw = cleanStr(value, 120, '').replace(/[^a-zA-Z0-9_-]/g, '-');
  return raw || `doc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function sanitizeImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_IMAGE_LEN) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\/[a-zA-Z0-9/._-]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeTargetUrl(value: unknown): string {
  if (typeof value !== 'string') return '#/advertise';
  const trimmed = value.trim().slice(0, 300);
  if (!trimmed) return '#/advertise';
  if (trimmed.startsWith('#/') || trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return '#/advertise';
  }
  return '#/advertise';
}

function cleanLocalizedMap(input: unknown, maxLen: number): Record<string, string> {
  const out: Record<string, string> = {};
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const obj = input as Record<string, unknown>;
    for (const lang of ALLOWED_LANGS) {
      if (typeof obj[lang] === 'string') {
        out[lang] = obj[lang].slice(0, maxLen);
      }
    }
  }
  if (Object.keys(out).length === 0) {
    return { ml: '', en: '' };
  }
  return out;
}

function cleanLocalizedBody(input: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const obj = input as Record<string, unknown>;
    for (const lang of ALLOWED_LANGS) {
      if (Array.isArray(obj[lang])) {
        out[lang] = (obj[lang] as unknown[])
          .filter((item): item is string => typeof item === 'string')
          .slice(0, 100)
          .map((item) => item.slice(0, 5000));
      }
    }
  }
  if (Object.keys(out).length === 0) {
    return { ml: [], en: [] };
  }
  return out;
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

function hashPasswordScrypt(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordScrypt(password: string, salt: string, storedHex: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getStoredAdminAuth(): { salt: string; hash: string } | null {
  const row = sqlite.prepare('SELECT value_json FROM settings WHERE key = ?').get('admin_auth') as
    | { value_json: string }
    | undefined;
  if (!row) return null;
  const parsed = parseJsonSafe<{ salt?: string; hash?: string } | null>(row.value_json, null);
  if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
    return { salt: parsed.salt, hash: parsed.hash };
  }
  return null;
}

function createSessionToken(): string {
  const now = Date.now();
  sqlite.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  sqlite
    .prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)')
    .run(tokenHash, now + SESSION_TTL_MS);
  return token;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = sqlite
    .prepare('SELECT expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { expires_at: number } | undefined;
  if (!row) return false;
  if (row.expires_at <= Date.now()) {
    sqlite.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'Unauthorized. Please sign in to the Newsroom.' });
    return;
  }
  next();
}

// Simple per-IP login attempt limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < 10;
}
function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}
function clearFailedAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

// --- Row Mappers ---
function mapArticleRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    slug: String(row.slug),
    category: String(row.category),
    coverImage: String(row.cover_image || ''),
    imageCaption: parseJsonSafe(row.image_caption_json, { ml: '', en: '' }),
    author: String(row.author),
    publishedDate: String(row.published_date),
    publishedAt: String(row.published_at || ''),
    status: row.status === 'draft' ? 'draft' : 'published',
    readingMinutes: Number(row.reading_minutes) || 1,
    views: Number(row.views) || 0,
    isBreaking: Boolean(row.is_breaking),
    isFeatured: Boolean(row.is_featured),
    title: parseJsonSafe(row.title_json, { ml: '', en: '' }),
    excerpt: parseJsonSafe(row.excerpt_json, { ml: '', en: '' }),
    body: parseJsonSafe(row.body_json, { ml: [], en: [] }),
    pullQuote: parseJsonSafe(row.pull_quote_json, { ml: '', en: '' }),
  };
}

function mapBreakingRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    articleSlug: row.article_slug ? String(row.article_slug) : undefined,
    text: parseJsonSafe(row.text_json, { ml: '', en: '' }),
  };
}

function mapPhotoRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    imageUrl: String(row.image_url),
    category: String(row.category),
    album: String(row.album || 'Editorial'),
    date: String(row.date),
    photographer: String(row.photographer || 'NAYANAM Desk'),
    caption: parseJsonSafe(row.caption_json, { ml: '', en: '' }),
    location: parseJsonSafe(row.location_json, { ml: '', en: '' }),
  };
}

function mapAdRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    position: String(row.position),
    sponsor: String(row.sponsor),
    targetUrl: String(row.target_url || '#/advertise'),
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    active: Boolean(row.active),
  };
}

function mapEnquiryRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    organization: String(row.organization || ''),
    placement: String(row.placement),
    message: String(row.message || ''),
    createdAt: String(row.created_at_label || ''),
  };
}

function readSiteSettings(): SiteSettingsRow {
  const row = sqlite.prepare('SELECT value_json FROM settings WHERE key = ?').get('site') as
    | { value_json: string }
    | undefined;
  if (!row) return DEFAULT_SETTINGS;
  const parsed = parseJsonSafe<Partial<SiteSettingsRow>>(row.value_json, {});
  return {
    siteTitle: cleanStr(parsed.siteTitle, 80, DEFAULT_SETTINGS.siteTitle),
    editorName: cleanStr(parsed.editorName, 100, DEFAULT_SETTINGS.editorName),
    editorEmail: cleanStr(parsed.editorEmail, 160, DEFAULT_SETTINGS.editorEmail),
    contactEmail: cleanStr(parsed.contactEmail, 160, DEFAULT_SETTINGS.contactEmail),
    contactPhone: cleanStr(parsed.contactPhone, 40, DEFAULT_SETTINGS.contactPhone),
    defaultLang: ALLOWED_LANGS.includes(parsed.defaultLang as LangKey)
      ? (parsed.defaultLang as LangKey)
      : DEFAULT_SETTINGS.defaultLang,
  };
}

// --- Express App ---
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Public endpoints (no drafts, no inactive ads, no enquiries, no auth hash)
app.get('/api/public/data', (_req, res) => {
  const articles = sqlite
    .prepare(
      'SELECT * FROM articles WHERE status = ? ORDER BY published_date DESC, created_at DESC LIMIT 60'
    )
    .all('published') as Record<string, unknown>[];
  const breaking = sqlite
    .prepare('SELECT * FROM breaking ORDER BY created_at DESC LIMIT 30')
    .all() as Record<string, unknown>[];
  const photos = sqlite
    .prepare('SELECT * FROM photos ORDER BY date DESC, created_at DESC LIMIT 60')
    .all() as Record<string, unknown>[];
  const ads = sqlite
    .prepare('SELECT * FROM ads WHERE active = 1 ORDER BY created_at DESC LIMIT 30')
    .all() as Record<string, unknown>[];

  res.json({
    articles: articles.map(mapArticleRow),
    breaking: breaking.map(mapBreakingRow),
    photos: photos.map(mapPhotoRow),
    ads: ads.map(mapAdRow),
    settings: readSiteSettings(),
  });
});

app.post('/api/enquiries', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const name = cleanStr(body.name, 120);
  const email = cleanStr(body.email, 160);
  const organization = cleanStr(body.organization, 160);
  const message = cleanStr(body.message, 1500);
  const placement = ALLOWED_PLACEMENTS.includes(
    body.placement as (typeof ALLOWED_PLACEMENTS)[number]
  )
    ? String(body.placement)
    : 'homepage_banner';
  const createdAtLabel = cleanStr(body.createdAt, 60, new Date().toLocaleString('en-GB'));

  if (!name || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    res.status(400).json({ error: 'Please provide a valid name and email address.' });
    return;
  }

  const id = cleanId(body.id || `enq-${Date.now()}`);
  sqlite
    .prepare(
      `INSERT INTO enquiries (id, name, email, organization, placement, message, created_at_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, name, email, organization, placement, message, createdAtLabel, Date.now());

  res.status(201).json({ ok: true, id });
});

// Admin Auth endpoints
app.get('/api/admin/status', (_req, res) => {
  const envPass = getEnvAdminPassword();
  const stored = getStoredAdminAuth();
  res.json({
    needsSetup: !envPass && !stored,
    usingEnvPassword: Boolean(envPass),
  });
});

app.post('/api/admin/setup', (req, res) => {
  const envPass = getEnvAdminPassword();
  if (envPass) {
    res.status(409).json({ error: 'Admin password is already configured via environment secret.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }

  const { salt, hash } = hashPasswordScrypt(password);
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const existing = sqlite
      .prepare('SELECT key FROM settings WHERE key = ?')
      .get('admin_auth');
    if (existing) {
      sqlite.exec('ROLLBACK');
      res.status(409).json({ error: 'Admin password has already been set.' });
      return;
    }
    sqlite
      .prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)')
      .run('admin_auth', JSON.stringify({ salt, hash }));
    sqlite.exec('COMMIT');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    console.error('Admin setup error:', err);
    res.status(500).json({ error: 'Failed to save admin password.' });
    return;
  }

  const token = createSessionToken();
  res.status(201).json({ token });
});

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password) {
    res.status(400).json({ error: 'Please enter your admin password.' });
    return;
  }

  const envPass = getEnvAdminPassword();
  let ok = false;

  if (envPass) {
    ok = crypto.timingSafeEqual(sha256Buffer(password), sha256Buffer(envPass));
  } else {
    const stored = getStoredAdminAuth();
    if (!stored) {
      res.status(409).json({ error: 'Admin password is not set yet. Please set it first.' });
      return;
    }
    ok = verifyPasswordScrypt(password, stored.salt, stored.hash);
  }

  if (!ok) {
    recordFailedAttempt(ip);
    res.status(401).json({ error: 'Incorrect password. Please try again.' });
    return;
  }

  clearFailedAttempts(ip);
  const token = createSessionToken();
  res.json({ token });
});

app.post('/api/admin/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    sqlite.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }
  res.json({ ok: true });
});

// Protected Admin endpoints
app.get('/api/admin/data', requireAdmin, (_req, res) => {
  const articles = sqlite
    .prepare('SELECT * FROM articles ORDER BY published_date DESC, created_at DESC LIMIT 200')
    .all() as Record<string, unknown>[];
  const breaking = sqlite
    .prepare('SELECT * FROM breaking ORDER BY created_at DESC LIMIT 50')
    .all() as Record<string, unknown>[];
  const photos = sqlite
    .prepare('SELECT * FROM photos ORDER BY date DESC, created_at DESC LIMIT 100')
    .all() as Record<string, unknown>[];
  const ads = sqlite
    .prepare('SELECT * FROM ads ORDER BY created_at DESC LIMIT 100')
    .all() as Record<string, unknown>[];
  const enquiries = sqlite
    .prepare('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 150')
    .all() as Record<string, unknown>[];

  res.json({
    articles: articles.map(mapArticleRow),
    breaking: breaking.map(mapBreakingRow),
    photos: photos.map(mapPhotoRow),
    ads: ads.map(mapAdRow),
    enquiries: enquiries.map(mapEnquiryRow),
    settings: readSiteSettings(),
  });
});

app.post('/api/admin/articles', requireAdmin, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const id = cleanId(body.id);
  const slug = cleanId(body.slug || id);
  const category = cleanStr(body.category, 40, 'kerala');
  const coverImage = sanitizeImageUrl(body.coverImage);
  const imageCaption = cleanLocalizedMap(body.imageCaption, 300);
  const author = cleanStr(body.author, 100, 'NAYANAM Desk');
  const publishedDate = cleanStr(
    body.publishedDate,
    20,
    new Date().toISOString().slice(0, 10)
  );
  const publishedAt = cleanStr(body.publishedAt, 60, '');
  const status = body.status === 'draft' ? 'draft' : 'published';
  const readingMinutes = Math.min(240, Math.max(1, Number(body.readingMinutes) || 1));
  const views = Math.min(100_000_000, Math.max(0, Number(body.views) || 0));
  const isBreaking = body.isBreaking ? 1 : 0;
  const isFeatured = body.isFeatured ? 1 : 0;
  const title = cleanLocalizedMap(body.title, 300);
  const excerpt = cleanLocalizedMap(body.excerpt, 1000);
  const bodyObj = cleanLocalizedBody(body.body);
  const pullQuote = cleanLocalizedMap(body.pullQuote, 500);

  if (!title.ml && !title.en) {
    res.status(400).json({ error: 'Article headline is required.' });
    return;
  }

  const existing = sqlite.prepare('SELECT id, created_at FROM articles WHERE id = ?').get(id) as
    | { id: string; created_at: number }
    | undefined;
  const createdAt = existing ? existing.created_at : Date.now();

  sqlite
    .prepare(
      `INSERT INTO articles (
        id, slug, category, cover_image, image_caption_json, author, published_date, published_at,
        status, reading_minutes, views, is_breaking, is_featured, title_json, excerpt_json,
        body_json, pull_quote_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        slug = excluded.slug,
        category = excluded.category,
        cover_image = excluded.cover_image,
        image_caption_json = excluded.image_caption_json,
        author = excluded.author,
        published_date = excluded.published_date,
        published_at = excluded.published_at,
        status = excluded.status,
        reading_minutes = excluded.reading_minutes,
        views = excluded.views,
        is_breaking = excluded.is_breaking,
        is_featured = excluded.is_featured,
        title_json = excluded.title_json,
        excerpt_json = excluded.excerpt_json,
        body_json = excluded.body_json,
        pull_quote_json = excluded.pull_quote_json`
    )
    .run(
      id,
      slug,
      category,
      coverImage,
      JSON.stringify(imageCaption),
      author,
      publishedDate,
      publishedAt,
      status,
      readingMinutes,
      views,
      isBreaking,
      isFeatured,
      JSON.stringify(title),
      JSON.stringify(excerpt),
      JSON.stringify(bodyObj),
      JSON.stringify(pullQuote),
      createdAt
    );

  const saved = sqlite.prepare('SELECT * FROM articles WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.json(mapArticleRow(saved));
});

app.patch('/api/admin/articles/:id/translations', requireAdmin, (req, res) => {
  const id = cleanId(req.params.id);
  const title = cleanLocalizedMap(req.body?.title, 300);
  const result = sqlite
    .prepare('UPDATE articles SET title_json = ? WHERE id = ?')
    .run(JSON.stringify(title), id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Article not found.' });
    return;
  }
  res.json({ ok: true, id, title });
});

app.delete('/api/admin/articles/:id', requireAdmin, (req, res) => {
  sqlite.prepare('DELETE FROM articles WHERE id = ?').run(cleanId(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/breaking', requireAdmin, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const id = cleanId(body.id);
  const articleSlug = cleanStr(body.articleSlug, 160);
  const text = cleanLocalizedMap(body.text, 300);
  if (!text.ml && !text.en) {
    res.status(400).json({ error: 'Breaking headline text is required.' });
    return;
  }
  sqlite
    .prepare(
      'INSERT INTO breaking (id, article_slug, text_json, created_at) VALUES (?, ?, ?, ?)'
    )
    .run(id, articleSlug, JSON.stringify(text), Date.now());
  const saved = sqlite.prepare('SELECT * FROM breaking WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.status(201).json(mapBreakingRow(saved));
});

app.delete('/api/admin/breaking/:id', requireAdmin, (req, res) => {
  sqlite.prepare('DELETE FROM breaking WHERE id = ?').run(cleanId(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/photos', requireAdmin, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const id = cleanId(body.id);
  const imageUrl = sanitizeImageUrl(body.imageUrl);
  if (!imageUrl) {
    res.status(400).json({ error: 'A valid photo image is required.' });
    return;
  }
  const category = cleanStr(body.category, 40, 'kerala');
  const album = cleanStr(body.album, 80, 'Editorial');
  const date = cleanStr(body.date, 20, new Date().toISOString().slice(0, 10));
  const photographer = cleanStr(body.photographer, 100, 'NAYANAM Desk');
  const caption = cleanLocalizedMap(body.caption, 400);
  const location = cleanLocalizedMap(body.location, 160);

  sqlite
    .prepare(
      `INSERT INTO photos (id, image_url, category, album, date, photographer, caption_json, location_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      imageUrl,
      category,
      album,
      date,
      photographer,
      JSON.stringify(caption),
      JSON.stringify(location),
      Date.now()
    );
  const saved = sqlite.prepare('SELECT * FROM photos WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.status(201).json(mapPhotoRow(saved));
});

app.delete('/api/admin/photos/:id', requireAdmin, (req, res) => {
  sqlite.prepare('DELETE FROM photos WHERE id = ?').run(cleanId(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/ads', requireAdmin, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const id = cleanId(body.id);
  const title = cleanStr(body.title, 120);
  const sponsor = cleanStr(body.sponsor, 120);
  if (!title || !sponsor) {
    res.status(400).json({ error: 'Placement title and sponsor are required.' });
    return;
  }
  const position = ALLOWED_PLACEMENTS.includes(
    body.position as (typeof ALLOWED_PLACEMENTS)[number]
  )
    ? String(body.position)
    : 'homepage_banner';
  const targetUrl = sanitizeTargetUrl(body.targetUrl);
  const imageUrl = sanitizeImageUrl(body.imageUrl);
  const active = body.active === false ? 0 : 1;

  sqlite
    .prepare(
      `INSERT INTO ads (id, title, position, sponsor, target_url, image_url, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, title, position, sponsor, targetUrl, imageUrl, active, Date.now());
  const saved = sqlite.prepare('SELECT * FROM ads WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  res.status(201).json(mapAdRow(saved));
});

app.patch('/api/admin/ads/:id/toggle', requireAdmin, (req, res) => {
  const id = cleanId(req.params.id);
  const active = req.body?.active ? 1 : 0;
  const result = sqlite.prepare('UPDATE ads SET active = ? WHERE id = ?').run(active, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Advertisement not found.' });
    return;
  }
  res.json({ ok: true, id, active: Boolean(active) });
});

app.delete('/api/admin/ads/:id', requireAdmin, (req, res) => {
  sqlite.prepare('DELETE FROM ads WHERE id = ?').run(cleanId(req.params.id));
  res.json({ ok: true });
});

app.delete('/api/admin/enquiries/:id', requireAdmin, (req, res) => {
  sqlite.prepare('DELETE FROM enquiries WHERE id = ?').run(cleanId(req.params.id));
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const next: SiteSettingsRow = {
    siteTitle: cleanStr(body.siteTitle, 80, DEFAULT_SETTINGS.siteTitle),
    editorName: cleanStr(body.editorName, 100, DEFAULT_SETTINGS.editorName),
    editorEmail: cleanStr(body.editorEmail, 160, DEFAULT_SETTINGS.editorEmail),
    contactEmail: cleanStr(body.contactEmail, 160, DEFAULT_SETTINGS.contactEmail),
    contactPhone: cleanStr(body.contactPhone, 40, DEFAULT_SETTINGS.contactPhone),
    defaultLang: ALLOWED_LANGS.includes(body.defaultLang as LangKey)
      ? (body.defaultLang as LangKey)
      : DEFAULT_SETTINGS.defaultLang,
  };
  sqlite
    .prepare(
      `INSERT INTO settings (key, value_json) VALUES ('site', ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
    )
    .run(JSON.stringify(next));
  res.json(next);
});

app.post('/api/admin/clear', requireAdmin, (_req, res) => {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    sqlite.exec('DELETE FROM articles;');
    sqlite.exec('DELETE FROM breaking;');
    sqlite.exec('DELETE FROM photos;');
    sqlite.exec('DELETE FROM ads;');
    sqlite.exec('DELETE FROM enquiries;');
    sqlite.exec('COMMIT');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    console.error('Clear data error:', err);
    res.status(500).json({ error: 'Failed to clear uploaded data.' });
    return;
  }
  res.json({ ok: true });
});

// Serve frontend
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NAYANAM server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
