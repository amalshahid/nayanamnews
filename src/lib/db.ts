import type {
  AdEnquiry,
  AdItem,
  Article,
  BreakingItem,
  Lang,
  LocalizedText,
  PhotoItem,
  SiteSettings,
} from '../types';
import { supabase } from './supabase';

const MAX_STR_IMAGE = 750000;
const ALLOWED_LANGS = ['ml', 'en', 'ar', 'fr', 'es', 'tr'] as const;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

function clampLocalizedMap(
  input: Partial<Record<Lang, string>> | undefined,
  maxLen: number
): LocalizedText {
  const out: LocalizedText = { ml: '', en: '' };
  if (!input) return out;
  for (const key of ALLOWED_LANGS) {
    const val = input[key];
    if (typeof val === 'string') {
      out[key] = val.slice(0, maxLen);
    }
  }
  return out;
}

function clampLocalizedBody(
  input: Partial<Record<'ml' | 'en', string[]>> | undefined
): Record<'ml' | 'en', string[]> {
  const ml = Array.isArray(input?.ml)
    ? input.ml.filter((item): item is string => typeof item === 'string').slice(0, 100)
    : [];
  const en = Array.isArray(input?.en)
    ? input.en.filter((item): item is string => typeof item === 'string').slice(0, 100)
    : [];
  return { ml, en };
}

function throwDbError(error: { code?: string; message?: string } | null, fallback: string): never {
  if (error?.code === 'PGRST205' || error?.message?.includes('schema cache')) {
    throw new Error(
      'SUPABASE_SCHEMA_MISSING: Please run supabase/schema.sql in your Supabase SQL Editor.'
    );
  }
  if (error?.code === '42501' || error?.message?.toLowerCase().includes('row-level security')) {
    throw new Error('Permission denied. Please sign in with the authorized editor account.');
  }
  console.error('Supabase Error:', error?.code, error?.message);
  throw new Error(error?.message || fallback);
}

function mapArticleRow(row: Record<string, unknown>): Article {
  const bodyObj = (row.body as Record<string, unknown> | null) || {};
  return {
    id: String(row.id || ''),
    slug: String(row.slug || ''),
    category: String(row.category || 'kerala'),
    coverImage: String(row.cover_image || ''),
    imageCaption: clampLocalizedMap(row.image_caption as Partial<Record<Lang, string>>, 300),
    author: String(row.author || 'NAYANAM Desk'),
    publishedDate: String(row.published_date || new Date().toISOString().slice(0, 10)),
    publishedAt: String(row.published_at || ''),
    status: row.status === 'draft' ? 'draft' : 'published',
    readingMinutes: Number(row.reading_minutes) || 1,
    views: Number(row.views) || 0,
    isBreaking: Boolean(row.is_breaking),
    isFeatured: Boolean(row.is_featured),
    title: clampLocalizedMap(row.title as Partial<Record<Lang, string>>, 300),
    excerpt: clampLocalizedMap(row.excerpt as Partial<Record<Lang, string>>, 1000),
    body: {
      ml: Array.isArray(bodyObj.ml) ? (bodyObj.ml as string[]) : [],
      en: Array.isArray(bodyObj.en) ? (bodyObj.en as string[]) : [],
    },
    pullQuote: clampLocalizedMap(row.pull_quote as Partial<Record<Lang, string>>, 500),
  };
}

function mapBreakingRow(row: Record<string, unknown>): BreakingItem {
  return {
    id: String(row.id || ''),
    articleSlug: String(row.article_slug || ''),
    text: clampLocalizedMap(row.text as Partial<Record<Lang, string>>, 300),
  };
}

function mapPhotoRow(row: Record<string, unknown>): PhotoItem {
  return {
    id: String(row.id || ''),
    imageUrl: String(row.image_url || ''),
    category: String(row.category || 'kerala'),
    album: String(row.album || 'Editorial'),
    date: String(row.date || ''),
    photographer: String(row.photographer || 'NAYANAM Desk'),
    caption: clampLocalizedMap(row.caption as Partial<Record<Lang, string>>, 400),
    location: clampLocalizedMap(row.location as Partial<Record<Lang, string>>, 160),
  };
}

function mapAdRow(row: Record<string, unknown>): AdItem {
  const pos = String(row.position || 'homepage_banner');
  return {
    id: String(row.id || ''),
    title: String(row.title || ''),
    position:
      pos === 'sidebar' || pos === 'category_sponsor' ? pos : 'homepage_banner',
    sponsor: String(row.sponsor || ''),
    targetUrl: String(row.target_url || '#/advertise'),
    imageUrl: String(row.image_url || ''),
    active: Boolean(row.active),
  };
}

function mapEnquiryRow(row: Record<string, unknown>): AdEnquiry {
  return {
    id: String(row.id || ''),
    name: String(row.name || ''),
    email: String(row.email || ''),
    organization: String(row.organization || ''),
    placement: String(row.placement || 'homepage_banner'),
    message: String(row.message || ''),
    createdAt: String(row.created_at_label || ''),
  };
}

function mapSettingsRow(row: Record<string, unknown>): SiteSettings {
  const lang = String(row.default_lang || 'ml');
  return {
    siteTitle: String(row.site_title || 'നയനം'),
    editorName: String(row.editor_name || 'Sidra Editor'),
    editorEmail: String(row.editor_email || 'sidrafriends25@gmail.com'),
    contactEmail: String(row.contact_email || 'sidrafriends25@gmail.com'),
    contactPhone: String(row.contact_phone || '+91 77367 09177'),
    defaultLang: (ALLOWED_LANGS as readonly string[]).includes(lang) ? (lang as Lang) : 'ml',
  };
}

export async function fetchPublicArticles(): Promise<Article[]> {
  const { data, error } = await supabase
    .from('articles')
    .select('*')
    .eq('status', 'published')
    .order('published_date', { ascending: false })
    .limit(60);
  if (error) throwDbError(error, 'Failed to load articles.');
  return (data || []).map((row) => mapArticleRow(row as Record<string, unknown>));
}

export async function fetchAllArticlesAdmin(): Promise<Article[]> {
  const { data, error } = await supabase
    .from('articles')
    .select('*')
    .order('published_date', { ascending: false })
    .limit(100);
  if (error) throwDbError(error, 'Failed to load articles.');
  return (data || []).map((row) => mapArticleRow(row as Record<string, unknown>));
}

export async function saveArticleDoc(article: Article, _isNew: boolean): Promise<void> {
  const id = sanitizeId(article.id);
  const payload = {
    id,
    slug: sanitizeId(article.slug),
    category: (article.category || 'kerala').slice(0, 40),
    cover_image: (article.coverImage || '').slice(0, MAX_STR_IMAGE),
    image_caption: clampLocalizedMap(article.imageCaption, 300),
    author: (article.author || 'NAYANAM Desk').slice(0, 100),
    published_date: (article.publishedDate || new Date().toISOString().slice(0, 10)).slice(0, 20),
    published_at: (article.publishedAt || '').slice(0, 60),
    status: article.status === 'draft' ? 'draft' : 'published',
    reading_minutes: Math.min(240, Math.max(0, Number(article.readingMinutes) || 1)),
    views: Math.min(100000000, Math.max(0, Number(article.views) || 0)),
    is_breaking: Boolean(article.isBreaking),
    is_featured: Boolean(article.isFeatured),
    title: clampLocalizedMap(article.title, 300),
    excerpt: clampLocalizedMap(article.excerpt, 1000),
    body: clampLocalizedBody(article.body),
    pull_quote: clampLocalizedMap(article.pullQuote, 500),
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from('articles').upsert(payload, { onConflict: 'id' });
  if (error) throwDbError(error, 'Failed to save article.');
}

export async function saveArticleTranslationsDoc(
  id: string,
  title: Article['title']
): Promise<void> {
  const { error } = await supabase
    .from('articles')
    .update({
      title: clampLocalizedMap(title, 300),
      updated_at: new Date().toISOString(),
    })
    .eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to save translations.');
}

export async function toggleArticleFeaturedDoc(
  id: string,
  isFeatured: boolean
): Promise<void> {
  const { error } = await supabase
    .from('articles')
    .update({
      is_featured: isFeatured,
      updated_at: new Date().toISOString(),
    })
    .eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to update homepage highlight.');
}

export async function deleteArticleDoc(id: string): Promise<void> {
  const { error } = await supabase.from('articles').delete().eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to delete article.');
}

export async function fetchBreakingDocs(): Promise<BreakingItem[]> {
  const { data, error } = await supabase
    .from('breaking')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throwDbError(error, 'Failed to load breaking news.');
  return (data || []).map((row) => mapBreakingRow(row as Record<string, unknown>));
}

export async function addBreakingDoc(item: BreakingItem): Promise<void> {
  const { error } = await supabase.from('breaking').insert({
    id: sanitizeId(item.id),
    article_slug: (item.articleSlug || '').slice(0, 160),
    text: clampLocalizedMap(item.text, 300),
  });
  if (error) throwDbError(error, 'Failed to add breaking news.');
}

export async function deleteBreakingDoc(id: string): Promise<void> {
  const { error } = await supabase.from('breaking').delete().eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to delete breaking news.');
}

export async function fetchPhotoDocs(): Promise<PhotoItem[]> {
  const { data, error } = await supabase
    .from('photos')
    .select('*')
    .order('date', { ascending: false })
    .limit(60);
  if (error) throwDbError(error, 'Failed to load photos.');
  return (data || []).map((row) => mapPhotoRow(row as Record<string, unknown>));
}

export async function addPhotoDoc(photo: PhotoItem): Promise<void> {
  const { error } = await supabase.from('photos').insert({
    id: sanitizeId(photo.id),
    image_url: photo.imageUrl.slice(0, MAX_STR_IMAGE),
    category: (photo.category || 'kerala').slice(0, 40),
    album: (photo.album || 'Editorial').slice(0, 80),
    date: (photo.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
    photographer: (photo.photographer || 'NAYANAM Desk').slice(0, 100),
    caption: clampLocalizedMap(photo.caption, 400),
    location: clampLocalizedMap(photo.location, 160),
  });
  if (error) throwDbError(error, 'Failed to upload photo.');
}

export async function deletePhotoDoc(id: string): Promise<void> {
  const { error } = await supabase.from('photos').delete().eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to delete photo.');
}

export async function fetchPublicAds(): Promise<AdItem[]> {
  const { data, error } = await supabase
    .from('ads')
    .select('*')
    .eq('active', true)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throwDbError(error, 'Failed to load advertisements.');
  return (data || []).map((row) => mapAdRow(row as Record<string, unknown>));
}

export async function fetchAllAdsAdmin(): Promise<AdItem[]> {
  const { data, error } = await supabase
    .from('ads')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throwDbError(error, 'Failed to load advertisements.');
  return (data || []).map((row) => mapAdRow(row as Record<string, unknown>));
}

export async function addAdDoc(ad: AdItem): Promise<void> {
  const { error } = await supabase.from('ads').insert({
    id: sanitizeId(ad.id),
    title: ad.title.slice(0, 120),
    position: ad.position,
    sponsor: ad.sponsor.slice(0, 120),
    target_url: (ad.targetUrl || '#/advertise').slice(0, 300),
    image_url: (ad.imageUrl || '').slice(0, MAX_STR_IMAGE),
    active: Boolean(ad.active),
  });
  if (error) throwDbError(error, 'Failed to save advertisement.');
}

export async function toggleAdDoc(id: string, active: boolean): Promise<void> {
  const { error } = await supabase
    .from('ads')
    .update({ active })
    .eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to update advertisement.');
}

export async function deleteAdDoc(id: string): Promise<void> {
  const { error } = await supabase.from('ads').delete().eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to delete advertisement.');
}

export async function submitEnquiryDoc(enquiry: AdEnquiry): Promise<void> {
  const placement = ['homepage_banner', 'sidebar', 'category_sponsor'].includes(
    enquiry.placement
  )
    ? enquiry.placement
    : 'homepage_banner';
  const { error } = await supabase.from('enquiries').insert({
    id: sanitizeId(enquiry.id),
    name: enquiry.name.slice(0, 120),
    email: enquiry.email.slice(0, 160),
    organization: (enquiry.organization || '').slice(0, 160),
    placement,
    message: (enquiry.message || '').slice(0, 1500),
    created_at_label: enquiry.createdAt.slice(0, 60),
  });
  if (error) throwDbError(error, 'Failed to submit enquiry.');
}

export async function fetchEnquiriesAdmin(): Promise<AdEnquiry[]> {
  const { data, error } = await supabase
    .from('enquiries')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throwDbError(error, 'Failed to load enquiries.');
  return (data || []).map((row) => mapEnquiryRow(row as Record<string, unknown>));
}

export async function deleteEnquiryDoc(id: string): Promise<void> {
  const { error } = await supabase.from('enquiries').delete().eq('id', sanitizeId(id));
  if (error) throwDbError(error, 'Failed to delete enquiry.');
}

export async function fetchSiteSettings(): Promise<SiteSettings | null> {
  const { data, error } = await supabase
    .from('settings')
    .select('*')
    .eq('id', 'site')
    .maybeSingle();
  if (error) throwDbError(error, 'Failed to load settings.');
  if (!data) return null;
  return mapSettingsRow(data as Record<string, unknown>);
}

export async function saveSiteSettings(settings: SiteSettings): Promise<void> {
  const { error } = await supabase.from('settings').upsert(
    {
      id: 'site',
      site_title: settings.siteTitle.slice(0, 80),
      editor_name: settings.editorName.slice(0, 100),
      editor_email: settings.editorEmail.slice(0, 160),
      contact_email: settings.contactEmail.slice(0, 160),
      contact_phone: settings.contactPhone.slice(0, 40),
      default_lang: settings.defaultLang,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (error) throwDbError(error, 'Failed to save settings.');
}

export async function clearAllContentAdmin(): Promise<void> {
  const tables = ['articles', 'breaking', 'photos', 'ads', 'enquiries'] as const;
  for (const tbl of tables) {
    const { error } = await supabase.from(tbl).delete().neq('id', '');
    if (error) throwDbError(error, `Failed to clear ${tbl}.`);
  }
}
