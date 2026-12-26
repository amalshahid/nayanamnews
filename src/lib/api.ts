import type {
  AdEnquiry,
  AdItem,
  Article,
  BreakingItem,
  PhotoItem,
  SiteSettings,
} from '../types';

export interface PublicDataPayload {
  articles: Article[];
  breaking: BreakingItem[];
  photos: PhotoItem[];
  ads: AdItem[];
  settings: SiteSettings;
}

export interface AdminDataPayload extends PublicDataPayload {
  enquiries: AdEnquiry[];
}

export interface AdminStatusPayload {
  needsSetup: boolean;
  usingEnvPassword: boolean;
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // Non-JSON response
  }
  return fallback;
}

async function parseJsonResponse<T>(res: Response, fallback: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    throw new Error(await parseError(res, fallback));
  }
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Database server is unreachable on this URL. Please republish the app after the latest build.'
    );
  }
  return (await res.json()) as T;
}

function authHeaders(token: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function apiGetPublicData(): Promise<PublicDataPayload> {
  const res = await fetch('/api/public/data');
  return parseJsonResponse<PublicDataPayload>(res, 'Could not load newsroom data.');
}

export async function apiSubmitEnquiry(payload: {
  name: string;
  email: string;
  organization: string;
  placement: string;
  message: string;
  createdAt: string;
}): Promise<void> {
  const res = await fetch('/api/enquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not submit enquiry.'));
}

export async function apiGetAdminStatus(): Promise<AdminStatusPayload> {
  const res = await fetch('/api/admin/status');
  return parseJsonResponse<AdminStatusPayload>(res, 'Could not check admin status.');
}

export async function apiSetupAdmin(password: string): Promise<string> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonResponse<{ token: string }>(res, 'Could not set admin password.');
  return data.token;
}

export async function apiLoginAdmin(password: string): Promise<string> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonResponse<{ token: string }>(res, 'Incorrect password.');
  return data.token;
}

export async function apiLogoutAdmin(token: string): Promise<void> {
  await fetch('/api/admin/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function apiGetAdminData(token: string): Promise<AdminDataPayload> {
  const res = await fetch('/api/admin/data', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonResponse<AdminDataPayload>(res, 'Could not load admin dashboard data.');
}

export async function apiSaveArticle(token: string, article: Article): Promise<Article> {
  const res = await fetch('/api/admin/articles', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(article),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not save article.'));
  return (await res.json()) as Article;
}

export async function apiSaveTranslations(
  token: string,
  id: string,
  title: Article['title']
): Promise<void> {
  const res = await fetch(`/api/admin/articles/${encodeURIComponent(id)}/translations`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not save translations.'));
}

export async function apiDeleteArticle(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/articles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete article.'));
}

export async function apiAddBreaking(token: string, item: BreakingItem): Promise<BreakingItem> {
  const res = await fetch('/api/admin/breaking', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(item),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not add breaking flash.'));
  return (await res.json()) as BreakingItem;
}

export async function apiDeleteBreaking(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/breaking/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete breaking flash.'));
}

export async function apiAddPhoto(token: string, photo: PhotoItem): Promise<PhotoItem> {
  const res = await fetch('/api/admin/photos', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(photo),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not save photo.'));
  return (await res.json()) as PhotoItem;
}

export async function apiDeletePhoto(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/photos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete photo.'));
}

export async function apiAddAd(token: string, ad: AdItem): Promise<AdItem> {
  const res = await fetch('/api/admin/ads', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(ad),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not save advertisement.'));
  return (await res.json()) as AdItem;
}

export async function apiToggleAd(token: string, id: string, active: boolean): Promise<void> {
  const res = await fetch(`/api/admin/ads/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ active }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not update advertisement.'));
}

export async function apiDeleteAd(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/ads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete advertisement.'));
}

export async function apiDeleteEnquiry(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/enquiries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove enquiry.'));
}

export async function apiSaveSettings(
  token: string,
  settings: SiteSettings
): Promise<SiteSettings> {
  const res = await fetch('/api/admin/settings', {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not save settings.'));
  return (await res.json()) as SiteSettings;
}

export async function apiClearContent(token: string): Promise<void> {
  const res = await fetch('/api/admin/clear', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not clear uploaded data.'));
}
