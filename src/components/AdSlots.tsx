import { useEffect, useState } from 'react';
import type { AdItem, Lang } from '../types';

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function getAdLabel(lang: Lang): string {
  switch (lang) {
    case 'ml':
      return 'പരസ്യം';
    case 'ar':
      return 'إعلان';
    case 'fr':
      return 'Publicité';
    case 'es':
      return 'Publicidad';
    case 'tr':
      return 'Reklam';
    default:
      return 'Advertisement';
  }
}

export interface HomeAdSlots {
  topBanner: AdItem[];
  sidebarSlot: AdItem[];
  midBanner: AdItem[];
  bottomBanner: AdItem[];
}

export function distributeHomeAds(ads: AdItem[]): HomeAdSlots {
  const active = ads.filter((a) => a.active);
  const explicitSidebar = active.filter((a) => a.position === 'sidebar');
  const mainPool = active.filter((a) => a.position === 'homepage_banner');

  const slots: HomeAdSlots = {
    topBanner: [],
    sidebarSlot: [],
    midBanner: [],
    bottomBanner: [],
  };

  // Place explicit sidebar ads in the side column first
  if (explicitSidebar.length > 0) {
    slots.sidebarSlot.push(...explicitSidebar);
  }

  // Spread homepage banner ads across distinct homepage locations
  // so ad #1, #2, #3, #4 never pile up in the same spot.
  const order: (keyof HomeAdSlots)[] =
    explicitSidebar.length > 0
      ? ['topBanner', 'midBanner', 'bottomBanner']
      : ['topBanner', 'sidebarSlot', 'midBanner', 'bottomBanner'];

  mainPool.forEach((ad, idx) => {
    const target = order[idx % order.length];
    slots[target].push(ad);
  });

  return slots;
}

function useRotatingAd(ads: AdItem[], intervalMs = 6500) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setIndex(0);
  }, [ads.length]);

  useEffect(() => {
    if (ads.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % ads.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [ads.length, paused, intervalMs]);

  const current = ads.length ? ads[index % ads.length] : null;
  return { current, index: index % (ads.length || 1), setIndex, setPaused };
}

interface AdCardProps {
  ad: AdItem;
  lang: Lang;
  variant: 'banner' | 'sidebar';
  onNavigate: (hash: string) => void;
}

function AdCard({ ad, lang, variant, onNavigate }: AdCardProps) {
  const label = getAdLabel(lang);
  const href = ad.targetUrl?.trim() || '#/advertise';
  const external = isExternalUrl(href);
  const isSidebar = variant === 'sidebar';

  const mediaFrameClass = isSidebar ? 'h-[320px]' : 'h-[220px] sm:h-[260px]';

  const inner = ad.imageUrl ? (
    <figure className="group overflow-hidden rounded-sm border border-navy/12 bg-white shadow-[0_6px_20px_-16px_rgba(10,23,78,0.35)] transition-colors hover:border-navy/30">
      <div className="flex items-center justify-between border-b border-navy/10 bg-white px-3.5 py-1.5 text-[10px] font-semibold tracking-[0.14em] text-ink/50 uppercase">
        <span>{label}</span>
        <span className="truncate pl-2 text-navy/65">{ad.sponsor}</span>
      </div>

      {/* Blurred ambient backdrop removes empty grey side bars for portrait or wide ads */}
      <div className={`relative flex w-full items-center justify-center overflow-hidden bg-navy/5 ${mediaFrameClass}`}>
        <img
          src={ad.imageUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-xl"
        />
        <img
          src={ad.imageUrl}
          alt={ad.title}
          className="relative z-10 h-full w-full object-contain drop-shadow-sm transition-transform duration-500 group-hover:scale-[1.02]"
        />
      </div>

      <figcaption className="flex items-center justify-between gap-3 bg-white px-3.5 py-2.5">
        <span className="truncate text-xs font-semibold text-navy group-hover:underline">
          {ad.title}
        </span>
        <span className="shrink-0 text-[11px] font-medium text-ink/55">{ad.sponsor}</span>
      </figcaption>
    </figure>
  ) : (
    <div
      className={`flex flex-col justify-between gap-3 rounded-sm border border-gold/40 bg-navy text-white ${
        isSidebar ? 'p-5' : 'p-6 sm:flex-row sm:items-center sm:p-7'
      }`}
    >
      <div>
        <p className="text-[10px] font-semibold tracking-[0.16em] text-gold uppercase">
          {label} · {ad.sponsor}
        </p>
        <h3 className={`headline mt-1.5 font-bold text-white ${isSidebar ? 'text-lg' : 'text-xl sm:text-2xl'}`}>
          {ad.title}
        </h3>
      </div>
      <span className="w-fit shrink-0 rounded-sm bg-gold px-4 py-2 text-xs font-semibold text-navy whitespace-nowrap">
        {ad.sponsor}
      </span>
    </div>
  );

  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="block">
      {inner}
    </a>
  ) : (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onNavigate(href);
      }}
      className="block"
    >
      {inner}
    </a>
  );
}

interface AdBannerSlotProps {
  ads: AdItem[];
  lang: Lang;
  onNavigate: (hash: string) => void;
  className?: string;
}

export function AdBannerSlot({ ads, lang, onNavigate, className = '' }: AdBannerSlotProps) {
  const { current, index, setIndex, setPaused } = useRotatingAd(ads, 6500);
  if (!current) return null;

  return (
    <div
      className={className}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <AdCard ad={current} lang={lang} variant="banner" onNavigate={onNavigate} />
      {ads.length > 1 && (
        <div
          className="mt-2 flex items-center justify-center gap-1.5"
          role="tablist"
          aria-label={getAdLabel(lang)}
        >
          {ads.map((ad, dotIndex) => (
            <button
              key={ad.id}
              type="button"
              role="tab"
              aria-selected={dotIndex === index}
              aria-label={`Ad ${dotIndex + 1} of ${ads.length}`}
              onClick={() => setIndex(dotIndex)}
              className={`h-1.5 rounded-full transition-all ${
                dotIndex === index ? 'w-5 bg-navy' : 'w-1.5 bg-navy/25 hover:bg-navy/50'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface AdSidebarSlotProps {
  ads: AdItem[];
  lang: Lang;
  onNavigate: (hash: string) => void;
}

export function AdSidebarSlot({ ads, lang, onNavigate }: AdSidebarSlotProps) {
  const { current, index, setIndex, setPaused } = useRotatingAd(ads, 4500);
  if (!current) return null;

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div key={current.id} className="transition-opacity duration-300">
        <AdCard ad={current} lang={lang} variant="sidebar" onNavigate={onNavigate} />
      </div>
      {ads.length > 1 && (
        <div
          className="mt-2.5 flex items-center justify-center gap-1.5"
          role="tablist"
          aria-label={getAdLabel(lang)}
        >
          {ads.map((ad, dotIndex) => (
            <button
              key={ad.id}
              type="button"
              role="tab"
              aria-selected={dotIndex === index}
              aria-label={`Ad ${dotIndex + 1} of ${ads.length}`}
              onClick={() => setIndex(dotIndex)}
              className={`h-1.5 rounded-full transition-all ${
                dotIndex === index ? 'w-5 bg-navy' : 'w-1.5 bg-navy/25 hover:bg-navy/50'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
