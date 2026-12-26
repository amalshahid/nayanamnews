import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

interface StoredAuth {
  salt: string;
  hash: string;
}

interface ArticleRecord {
  id: string;
  slug: string;
  category: string;
  coverImage: string;
  imageCaption: Record<string, string>;
  author: string;
  publishedDate: string;
  publishedAt: string;
  status: 'published' | 'draft';
  readingMinutes: number;
  views: number;
  isBreaking: boolean;
  isFeatured: boolean;
  title: Record<string, string>;
  excerpt: Record<string, string>;
  body: Record<string, string[]>;
  pullQuote: Record<string, string>;
  createdAt?: number;
}

interface BreakingRecord {
  id: string;
  articleSlug?: string;
  text: Record<string, string>;
  createdAt?: number;
}

interface PhotoRecord {
  id: string;
  imageUrl: string;
  category: string;
  album: string;
  date: string;
  photographer: string;
  caption: Record<string, string>;
  location: Record<string, string>;
  createdAt?: number;
}

interface AdRecord {
  id: string;
  title: string;
  position: string;
  sponsor: string;
  targetUrl: string;
  imageUrl?: string;
  active: boolean;
  createdAt?: number;
}

interface EnquiryRecord {
  id: string;
  name: string;
  email: string;
  organization: string;
  placement: string;
  message: string;
  createdAt: string;
  createdAtTs?: number;
}

interface JsonDbState {
  articles: ArticleRecord[];
  breaking: BreakingRecord[];
  photos: PhotoRecord[];
  ads: AdRecord[];
  enquiries: EnquiryRecord[];
  settings: SiteSettingsRow;
  adminAuth: StoredAuth | null;
  sessions: Record<string, number>;
}

const DEFAULT_SETTINGS: SiteSettingsRow = {
  siteTitle: 'NAYANAM',
  editorName: 'Sidra Editor',
  editorEmail: 'sidrafriends25@gmail.com',
  contactEmail: 'sidrafriends25@gmail.com',
  contactPhone: '+91 77367 09177',
  defaultLang: 'ml',
};

function resolveWritableDataDir(): string {
  const candidates = [
    path.resolve(__dirname, 'data'),
    path.join(os.tmpdir(), 'nayanam-data'),
  ];
  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const probe = path.join(dir, '.write-probe');
      fs.writeFileSync(probe, 'ok');
      fs.unlinkSync(probe);
      return dir;
    } catch {
      // Try next writable directory
    }
  }
  return os.tmpdir();
}

// --- Storage Abstraction (uses built-in node:sqlite on Node 22+, atomic JSON file fallback on older Node) ---
interface DataStore {
  kind: 'sqlite' | 'json';
  getPublicArticles(): ArticleRecord[];
  getAllArticles(): ArticleRecord[];
  upsertArticle(article: ArticleRecord): ArticleRecord;
  updateArticleTranslations(id: string, title: Record<string, string>): boolean;
  deleteArticle(id: string): void;
  getBreaking(limit: number): BreakingRecord[];
  addBreaking(item: BreakingRecord): BreakingRecord;
  deleteBreaking(id: string): void;
  getPhotos(limit: number): PhotoRecord[];
  addPhoto(photo: PhotoRecord): PhotoRecord;
  deletePhoto(id: string): void;
  getPublicAds(): AdRecord[];
  getAllAds(): AdRecord[];
  addAd(ad: AdRecord): AdRecord;
  toggleAd(id: string, active: boolean): boolean;
  deleteAd(id: string): void;
  getEnquiries(): EnquiryRecord[];
  addEnquiry(enquiry: EnquiryRecord): void;
  deleteEnquiry(id: string): void;
  getSettings(): SiteSettingsRow;
  saveSettings(settings: SiteSettingsRow): SiteSettingsRow;
  getAdminAuth(): StoredAuth | null;
  claimAdminAuth(auth: StoredAuth): boolean;
  createSession(tokenHash: string, expiresAt: number): void;
  getSessionExpiry(tokenHash: string): number | null;
  deleteSession(tokenHash: string): void;
  clearContent(): void;
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function cleanStr(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function normalizeSettings(raw: Partial<SiteSettingsRow> | null | undefined): SiteSettingsRow {
  const parsed = raw || {};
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

function mapArticleRow(row: Record<string, unknown>): ArticleRecord {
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

function mapBreakingRow(row: Record<string, unknown>): BreakingRecord {
  return {
    id: String(row.id),
    articleSlug: row.article_slug ? String(row.article_slug) : undefined,
    text: parseJsonSafe(row.text_json, { ml: '', en: '' }),
  };
}

function mapPhotoRow(row: Record<string, unknown>): PhotoRecord {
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

function mapAdRow(row: Record<string, unknown>): AdRecord {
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

function mapEnquiryRow(row: Record<string, unknown>): EnquiryRecord {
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

async function createDataStore(dataDir: string): Promise<DataStore> {
  try {
    const sqliteMod = await import('node:sqlite');
    const dbPath = path.join(dataDir, 'nayanam.db');
    const sqlite = new sqliteMod.DatabaseSync(dbPath);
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

    const existingSite = sqlite.prepare('SELECT value_json FROM settings WHERE key = ?').get('site');
    if (!existingSite) {
      sqlite
        .prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)')
        .run('site', JSON.stringify(DEFAULT_SETTINGS));
    }

    return {
      kind: 'sqlite',
      getPublicArticles() {
        const rows = sqlite
          .prepare('SELECT * FROM articles WHERE status = ? ORDER BY published_date DESC, created_at DESC LIMIT 60')
          .all('published') as Record<string, unknown>[];
        return rows.map(mapArticleRow);
      },
      getAllArticles() {
        const rows = sqlite
          .prepare('SELECT * FROM articles ORDER BY published_date DESC, created_at DESC LIMIT 200')
          .all() as Record<string, unknown>[];
        return rows.map(mapArticleRow);
      },
      upsertArticle(article) {
        const existing = sqlite.prepare('SELECT created_at FROM articles WHERE id = ?').get(article.id) as
          | { created_at: number }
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
            article.id,
            article.slug,
            article.category,
            article.coverImage,
            JSON.stringify(article.imageCaption),
            article.author,
            article.publishedDate,
            article.publishedAt,
            article.status,
            article.readingMinutes,
            article.views,
            article.isBreaking ? 1 : 0,
            article.isFeatured ? 1 : 0,
            JSON.stringify(article.title),
            JSON.stringify(article.excerpt),
            JSON.stringify(article.body),
            JSON.stringify(article.pullQuote),
            createdAt
          );
        const saved = sqlite.prepare('SELECT * FROM articles WHERE id = ?').get(article.id) as Record<
          string,
          unknown
        >;
        return mapArticleRow(saved);
      },
      updateArticleTranslations(id, title) {
        const result = sqlite
          .prepare('UPDATE articles SET title_json = ? WHERE id = ?')
          .run(JSON.stringify(title), id);
        return result.changes > 0;
      },
      deleteArticle(id) {
        sqlite.prepare('DELETE FROM articles WHERE id = ?').run(id);
      },
      getBreaking(limit) {
        const rows = sqlite
          .prepare('SELECT * FROM breaking ORDER BY created_at DESC LIMIT ?')
          .all(limit) as Record<string, unknown>[];
        return rows.map(mapBreakingRow);
      },
      addBreaking(item) {
        sqlite
          .prepare('INSERT INTO breaking (id, article_slug, text_json, created_at) VALUES (?, ?, ?, ?)')
          .run(item.id, item.articleSlug || '', JSON.stringify(item.text), Date.now());
        const saved = sqlite.prepare('SELECT * FROM breaking WHERE id = ?').get(item.id) as Record<
          string,
          unknown
        >;
        return mapBreakingRow(saved);
      },
      deleteBreaking(id) {
        sqlite.prepare('DELETE FROM breaking WHERE id = ?').run(id);
      },
      getPhotos(limit) {
        const rows = sqlite
          .prepare('SELECT * FROM photos ORDER BY date DESC, created_at DESC LIMIT ?')
          .all(limit) as Record<string, unknown>[];
        return rows.map(mapPhotoRow);
      },
      addPhoto(photo) {
        sqlite
          .prepare(
            `INSERT INTO photos (id, image_url, category, album, date, photographer, caption_json, location_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            photo.id,
            photo.imageUrl,
            photo.category,
            photo.album,
            photo.date,
            photo.photographer,
            JSON.stringify(photo.caption),
            JSON.stringify(photo.location),
            Date.now()
          );
        const saved = sqlite.prepare('SELECT * FROM photos WHERE id = ?').get(photo.id) as Record<
          string,
          unknown
        >;
        return mapPhotoRow(saved);
      },
      deletePhoto(id) {
        sqlite.prepare('DELETE FROM photos WHERE id = ?').run(id);
      },
      getPublicAds() {
        const rows = sqlite
          .prepare('SELECT * FROM ads WHERE active = 1 ORDER BY created_at DESC LIMIT 30')
          .all() as Record<string, unknown>[];
        return rows.map(mapAdRow);
      },
      getAllAds() {
        const rows = sqlite
          .prepare('SELECT * FROM ads ORDER BY created_at DESC LIMIT 100')
          .all() as Record<string, unknown>[];
        return rows.map(mapAdRow);
      },
      addAd(ad) {
        sqlite
          .prepare(
            `INSERT INTO ads (id, title, position, sponsor, target_url, image_url, active, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            ad.id,
            ad.title,
            ad.position,
            ad.sponsor,
            ad.targetUrl,
            ad.imageUrl || '',
            ad.active ? 1 : 0,
            Date.now()
          );
        const saved = sqlite.prepare('SELECT * FROM ads WHERE id = ?').get(ad.id) as Record<
          string,
          unknown
        >;
        return mapAdRow(saved);
      },
      toggleAd(id, active) {
        const result = sqlite.prepare('UPDATE ads SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
        return result.changes > 0;
      },
      deleteAd(id) {
        sqlite.prepare('DELETE FROM ads WHERE id = ?').run(id);
      },
      getEnquiries() {
        const rows = sqlite
          .prepare('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 150')
          .all() as Record<string, unknown>[];
        return rows.map(mapEnquiryRow);
      },
      addEnquiry(enquiry) {
        sqlite
          .prepare(
            `INSERT INTO enquiries (id, name, email, organization, placement, message, created_at_label, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            enquiry.id,
            enquiry.name,
            enquiry.email,
            enquiry.organization,
            enquiry.placement,
            enquiry.message,
            enquiry.createdAt,
            Date.now()
          );
      },
      deleteEnquiry(id) {
        sqlite.prepare('DELETE FROM enquiries WHERE id = ?').run(id);
      },
      getSettings() {
        const row = sqlite.prepare('SELECT value_json FROM settings WHERE key = ?').get('site') as
          | { value_json: string }
          | undefined;
        return normalizeSettings(parseJsonSafe<Partial<SiteSettingsRow>>(row?.value_json, {}));
      },
      saveSettings(settings) {
        const next = normalizeSettings(settings);
        sqlite
          .prepare(
            `INSERT INTO settings (key, value_json) VALUES ('site', ?)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
          )
          .run(JSON.stringify(next));
        return next;
      },
      getAdminAuth() {
        const row = sqlite.prepare('SELECT value_json FROM settings WHERE key = ?').get('admin_auth') as
          | { value_json: string }
          | undefined;
        if (!row) return null;
        const parsed = parseJsonSafe<Partial<StoredAuth> | null>(row.value_json, null);
        if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
          return { salt: parsed.salt, hash: parsed.hash };
        }
        return null;
      },
      claimAdminAuth(auth) {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const existing = sqlite
            .prepare('SELECT key FROM settings WHERE key = ?')
            .get('admin_auth');
          if (existing) {
            sqlite.exec('ROLLBACK');
            return false;
          }
          sqlite
            .prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)')
            .run('admin_auth', JSON.stringify(auth));
          sqlite.exec('COMMIT');
          return true;
        } catch (err) {
          sqlite.exec('ROLLBACK');
          throw err;
        }
      },
      createSession(tokenHash, expiresAt) {
        sqlite.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
        sqlite
          .prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)')
          .run(tokenHash, expiresAt);
      },
      getSessionExpiry(tokenHash) {
        const row = sqlite
          .prepare('SELECT expires_at FROM sessions WHERE token_hash = ?')
          .get(tokenHash) as { expires_at: number } | undefined;
        return row ? row.expires_at : null;
      },
      deleteSession(tokenHash) {
        sqlite.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      },
      clearContent() {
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
          throw err;
        }
      },
    };
  } catch (err) {
    console.warn('node:sqlite unavailable, falling back to atomic JSON database:', err);
  }

  // Fallback atomic JSON store for older Node runtimes
  const jsonPath = path.join(dataDir, 'nayanam.json');
  const loadState = (): JsonDbState => {
    try {
      if (fs.existsSync(jsonPath)) {
        const parsed = parseJsonSafe<Partial<JsonDbState>>(fs.readFileSync(jsonPath, 'utf8'), {});
        return {
          articles: Array.isArray(parsed.articles) ? parsed.articles : [],
          breaking: Array.isArray(parsed.breaking) ? parsed.breaking : [],
          photos: Array.isArray(parsed.photos) ? parsed.photos : [],
          ads: Array.isArray(parsed.ads) ? parsed.ads : [],
          enquiries: Array.isArray(parsed.enquiries) ? parsed.enquiries : [],
          settings: normalizeSettings(parsed.settings),
          adminAuth: parsed.adminAuth || null,
          sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        };
      }
    } catch {
      // Start fresh if unreadable
    }
    return {
      articles: [],
      breaking: [],
      photos: [],
      ads: [],
      enquiries: [],
      settings: { ...DEFAULT_SETTINGS },
      adminAuth: null,
      sessions: {},
    };
  };

  let state = loadState();
  const saveState = () => {
    const tmpPath = `${jsonPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state));
    fs.renameSync(tmpPath, jsonPath);
  };
  if (!fs.existsSync(jsonPath)) {
    saveState();
  }

  const stripCreatedAt = <T extends { createdAt?: number; createdAtTs?: number }>(item: T) => {
    const { createdAt: _c, createdAtTs: _t, ...rest } = item;
    return rest;
  };

  return {
    kind: 'json',
    getPublicArticles() {
      return state.articles
        .filter((a) => a.status === 'published')
        .sort((a, b) => b.publishedDate.localeCompare(a.publishedDate) || (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 60)
        .map((a) => stripCreatedAt(a) as ArticleRecord);
    },
    getAllArticles() {
      return [...state.articles]
        .sort((a, b) => b.publishedDate.localeCompare(a.publishedDate) || (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, 200)
        .map((a) => stripCreatedAt(a) as ArticleRecord);
    },
    upsertArticle(article) {
      const idx = state.articles.findIndex((a) => a.id === article.id);
      const saved = { ...article, createdAt: idx >= 0 ? state.articles[idx].createdAt : Date.now() };
      if (idx >= 0) state.articles[idx] = saved;
      else state.articles.unshift(saved);
      saveState();
      return stripCreatedAt(saved) as ArticleRecord;
    },
    updateArticleTranslations(id, title) {
      const target = state.articles.find((a) => a.id === id);
      if (!target) return false;
      target.title = title;
      saveState();
      return true;
    },
    deleteArticle(id) {
      state.articles = state.articles.filter((a) => a.id !== id);
      saveState();
    },
    getBreaking(limit) {
      return [...state.breaking]
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, limit)
        .map((b) => stripCreatedAt(b) as BreakingRecord);
    },
    addBreaking(item) {
      const saved = { ...item, createdAt: Date.now() };
      state.breaking.unshift(saved);
      saveState();
      return stripCreatedAt(saved) as BreakingRecord;
    },
    deleteBreaking(id) {
      state.breaking = state.breaking.filter((b) => b.id !== id);
      saveState();
    },
    getPhotos(limit) {
      return [...state.photos]
        .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))
        .slice(0, limit)
        .map((p) => stripCreatedAt(p) as PhotoRecord);
    },
    addPhoto(photo) {
      const saved = { ...photo, createdAt: Date.now() };
      state.photos.unshift(saved);
      saveState();
      return stripCreatedAt(saved) as PhotoRecord;
    },
    deletePhoto(id) {
      state.photos = state.photos.filter((p) => p.id !== id);
      saveState();
    },
    getPublicAds() {
      return state.ads
        .filter((a) => a.active)
        .slice(0, 30)
        .map((a) => stripCreatedAt(a) as AdRecord);
    },
    getAllAds() {
      return state.ads.slice(0, 100).map((a) => stripCreatedAt(a) as AdRecord);
    },
    addAd(ad) {
      const saved = { ...ad, createdAt: Date.now() };
      state.ads.unshift(saved);
      saveState();
      return stripCreatedAt(saved) as AdRecord;
    },
    toggleAd(id, active) {
      const target = state.ads.find((a) => a.id === id);
      if (!target) return false;
      target.active = active;
      saveState();
      return true;
    },
    deleteAd(id) {
      state.ads = state.ads.filter((a) => a.id !== id);
      saveState();
    },
    getEnquiries() {
      return [...state.enquiries]
        .sort((a, b) => (b.createdAtTs || 0) - (a.createdAtTs || 0))
        .slice(0, 150)
        .map((e) => {
          const { createdAtTs: _t, ...rest } = e;
          return rest;
        });
    },
    addEnquiry(enquiry) {
      state.enquiries.unshift({ ...enquiry, createdAtTs: Date.now() });
      saveState();
    },
    deleteEnquiry(id) {
      state.enquiries = state.enquiries.filter((e) => e.id !== id);
      saveState();
    },
    getSettings() {
      return normalizeSettings(state.settings);
    },
    saveSettings(settings) {
      state.settings = normalizeSettings(settings);
      saveState();
      return state.settings;
    },
    getAdminAuth() {
      return state.adminAuth;
    },
    claimAdminAuth(auth) {
      if (state.adminAuth) return false;
      state.adminAuth = auth;
      saveState();
      return true;
    },
    createSession(tokenHash, expiresAt) {
      const now = Date.now();
      for (const [k, exp] of Object.entries(state.sessions)) {
        if (exp <= now) delete state.sessions[k];
      }
      state.sessions[tokenHash] = expiresAt;
      saveState();
    },
    getSessionExpiry(tokenHash) {
      return state.sessions[tokenHash] ?? null;
    },
    deleteSession(tokenHash) {
      delete state.sessions[tokenHash];
      saveState();
    },
    clearContent() {
      state.articles = [];
      state.breaking = [];
      state.photos = [];
      state.ads = [];
      state.enquiries = [];
      saveState();
    },
  };
}

// --- Validation & Security Helpers ---
function cleanId(value: unknown): string {
  const raw = cleanStr(value, 120, '').replace(/[^a-zA-Z0-9_-]/g, '-');
  return raw || `doc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function sanitizeImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_LEN) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\/[a-zA-Z0-9/._-]+$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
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
  return Object.keys(out).length ? out : { ml: '', en: '' };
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
  return Object.keys(out).length ? out : { ml: [], en: [] };
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

function hashPasswordScrypt(password: string): StoredAuth {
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

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= Date.now()) return true;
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

async function startServer() {
  const dataDir = resolveWritableDataDir();
  const store = await createDataStore(dataDir);

  const createSessionToken = (): string => {
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    store.createSession(tokenHash, Date.now() + SESSION_TTL_MS);
    return token;
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Unauthorized. Please sign in to the Newsroom.' });
      return;
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiry = store.getSessionExpiry(tokenHash);
    if (!expiry || expiry <= Date.now()) {
      if (expiry) store.deleteSession(tokenHash);
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    next();
  };

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: store.kind });
  });

  app.get('/api/public/data', (_req, res) => {
    res.json({
      articles: store.getPublicArticles(),
      breaking: store.getBreaking(30),
      photos: store.getPhotos(60),
      ads: store.getPublicAds(),
      settings: store.getSettings(),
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
    const createdAt = cleanStr(body.createdAt, 60, new Date().toLocaleString('en-GB'));

    if (!name || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide a valid name and email address.' });
      return;
    }

    const id = cleanId(body.id || `enq-${Date.now()}`);
    store.addEnquiry({ id, name, email, organization, placement, message, createdAt });
    res.status(201).json({ ok: true, id });
  });

  app.get('/api/admin/status', (_req, res) => {
    const envPass = getEnvAdminPassword();
    const stored = store.getAdminAuth();
    res.json({
      needsSetup: !envPass && !stored,
      usingEnvPassword: Boolean(envPass),
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    if (getEnvAdminPassword()) {
      res.status(409).json({ error: 'Admin password is already configured via environment secret.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }
    const claimed = store.claimAdminAuth(hashPasswordScrypt(password));
    if (!claimed) {
      res.status(409).json({ error: 'Admin password has already been set.' });
      return;
    }
    res.status(201).json({ token: createSessionToken() });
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
      const stored = store.getAdminAuth();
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

    loginAttempts.delete(ip);
    res.json({ token: createSessionToken() });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      store.deleteSession(crypto.createHash('sha256').update(token).digest('hex'));
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/data', requireAdmin, (_req, res) => {
    res.json({
      articles: store.getAllArticles(),
      breaking: store.getBreaking(50),
      photos: store.getPhotos(100),
      ads: store.getAllAds(),
      enquiries: store.getEnquiries(),
      settings: store.getSettings(),
    });
  });

  app.post('/api/admin/articles', requireAdmin, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const id = cleanId(body.id);
    const title = cleanLocalizedMap(body.title, 300);
    if (!title.ml && !title.en) {
      res.status(400).json({ error: 'Article headline is required.' });
      return;
    }
    const saved = store.upsertArticle({
      id,
      slug: cleanId(body.slug || id),
      category: cleanStr(body.category, 40, 'kerala'),
      coverImage: sanitizeImageUrl(body.coverImage),
      imageCaption: cleanLocalizedMap(body.imageCaption, 300),
      author: cleanStr(body.author, 100, 'NAYANAM Desk'),
      publishedDate: cleanStr(body.publishedDate, 20, new Date().toISOString().slice(0, 10)),
      publishedAt: cleanStr(body.publishedAt, 60, ''),
      status: body.status === 'draft' ? 'draft' : 'published',
      readingMinutes: Math.min(240, Math.max(1, Number(body.readingMinutes) || 1)),
      views: Math.min(100_000_000, Math.max(0, Number(body.views) || 0)),
      isBreaking: Boolean(body.isBreaking),
      isFeatured: Boolean(body.isFeatured),
      title,
      excerpt: cleanLocalizedMap(body.excerpt, 1000),
      body: cleanLocalizedBody(body.body),
      pullQuote: cleanLocalizedMap(body.pullQuote, 500),
    });
    res.json(saved);
  });

  app.patch('/api/admin/articles/:id/translations', requireAdmin, (req, res) => {
    const id = cleanId(req.params.id);
    const title = cleanLocalizedMap(req.body?.title, 300);
    if (!store.updateArticleTranslations(id, title)) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    res.json({ ok: true, id, title });
  });

  app.delete('/api/admin/articles/:id', requireAdmin, (req, res) => {
    store.deleteArticle(cleanId(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/admin/breaking', requireAdmin, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const text = cleanLocalizedMap(body.text, 300);
    if (!text.ml && !text.en) {
      res.status(400).json({ error: 'Breaking headline text is required.' });
      return;
    }
    const saved = store.addBreaking({
      id: cleanId(body.id),
      articleSlug: cleanStr(body.articleSlug, 160) || undefined,
      text,
    });
    res.status(201).json(saved);
  });

  app.delete('/api/admin/breaking/:id', requireAdmin, (req, res) => {
    store.deleteBreaking(cleanId(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/admin/photos', requireAdmin, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const imageUrl = sanitizeImageUrl(body.imageUrl);
    if (!imageUrl) {
      res.status(400).json({ error: 'A valid photo image is required.' });
      return;
    }
    const saved = store.addPhoto({
      id: cleanId(body.id),
      imageUrl,
      category: cleanStr(body.category, 40, 'kerala'),
      album: cleanStr(body.album, 80, 'Editorial'),
      date: cleanStr(body.date, 20, new Date().toISOString().slice(0, 10)),
      photographer: cleanStr(body.photographer, 100, 'NAYANAM Desk'),
      caption: cleanLocalizedMap(body.caption, 400),
      location: cleanLocalizedMap(body.location, 160),
    });
    res.status(201).json(saved);
  });

  app.delete('/api/admin/photos/:id', requireAdmin, (req, res) => {
    store.deletePhoto(cleanId(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/admin/ads', requireAdmin, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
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
    const saved = store.addAd({
      id: cleanId(body.id),
      title,
      position,
      sponsor,
      targetUrl: sanitizeTargetUrl(body.targetUrl),
      imageUrl: sanitizeImageUrl(body.imageUrl) || undefined,
      active: body.active !== false,
    });
    res.status(201).json(saved);
  });

  app.patch('/api/admin/ads/:id/toggle', requireAdmin, (req, res) => {
    const id = cleanId(req.params.id);
    const active = Boolean(req.body?.active);
    if (!store.toggleAd(id, active)) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }
    res.json({ ok: true, id, active });
  });

  app.delete('/api/admin/ads/:id', requireAdmin, (req, res) => {
    store.deleteAd(cleanId(req.params.id));
    res.json({ ok: true });
  });

  app.delete('/api/admin/enquiries/:id', requireAdmin, (req, res) => {
    store.deleteEnquiry(cleanId(req.params.id));
    res.json({ ok: true });
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const saved = store.saveSettings(normalizeSettings(req.body as Partial<SiteSettingsRow>));
    res.json(saved);
  });

  app.post('/api/admin/clear', requireAdmin, (_req, res) => {
    store.clearContent();
    res.json({ ok: true });
  });

  // Return JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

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

  // Global error handler returning clean JSON
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NAYANAM server running on http://0.0.0.0:${PORT} (${store.kind}: ${dataDir})`);
  });
}

void startServer();
