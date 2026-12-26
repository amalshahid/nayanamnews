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

function useRotatingAd(ads: AdItem[], intervalMs = 6000) {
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

interface AdBannerSlotProps {
  ads: AdItem[];
  lang: Lang;
  onNavigate: (hash: string) => void;
  className?: string;
}

export function AdBannerSlot({ ads, lang, onNavigate, className = '' }: AdBannerSlotProps) {
  const { current, index, setIndex, setPaused } = useRotatingAd(ads, 6000);
  if (!current) return null;

  const label = getAdLabel(lang);
  const href = current.targetUrl?.trim() || '#/advertise';
  const external = isExternalUrl(href);

  const inner = current.imageUrl ? (
    <figure className="group overflow-hidden rounded-sm border border-navy/12 bg-paper/40 transition-colors hover:border-navy/30">
      <div className="flex items-center justify-between border-b border-navy/10 bg-white px-3.5 py-1.5 text-[10px] font-semibold tracking-[0.14em] text-ink/50 uppercase">
        <span>{label}</span>
        <span className="truncate pl-3 text-navy/65">{current.sponsor}</span>
      </div>
      <div className="relative flex h-[200px] w-full items-center justify-center overflow-hidden bg-paper sm:h-[260px]">
        <img
          src={current.imageUrl}
          alt={current.title}
          className="h-full w-full object-contain"
        />
      </div>
      <figcaption className="flex items-center justify-between gap-3 bg-white px-3.5 py-2">
        <span className="truncate text-xs font-semibold text-navy group-hover:underline">
          {current.title}
        </span>
        <span className="shrink-0 text-[11px] font-medium text-ink/55">{current.sponsor}</span>
      </figcaption>
    </figure>
  ) : (
    <div className="flex flex-col items-start justify-between gap-4 rounded-sm border border-gold/40 bg-navy p-6 text-white sm:flex-row sm:items-center sm:p-7">
      <div>
        <p className="text-[10px] font-semibold tracking-[0.16em] text-gold uppercase">
          {label} · {current.sponsor}
        </p>
        <h3 className="headline mt-1.5 text-xl font-bold text-white sm:text-2xl">
          {current.title}
        </h3>
      </div>
      <span className="shrink-0 rounded-sm bg-gold px-4 py-2 text-xs font-semibold text-navy whitespace-nowrap">
        {current.sponsor}
      </span>
    </div>
  );

  return (
    <div
      className={className}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {external ? (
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
      )}

      {ads.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5" role="tablist" aria-label={label}>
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
  const { current, index, setIndex, setPaused } = useRotatingAd(ads, 7000);
  if (!current) return null;

  const label = getAdLabel(lang);
  const href = current.targetUrl?.trim() || '#/advertise';
  const external = isExternalUrl(href);

  const inner = (
    <figure className="group overflow-hidden rounded-sm border border-navy/12 bg-white transition-colors hover:border-navy/30">
      <div className="flex items-center justify-between border-b border-navy/10 px-3 py-1.5 text-[10px] font-semibold tracking-[0.14em] text-ink/50 uppercase">
        <span>{label}</span>
        <span className="truncate pl-2 text-navy/65">{current.sponsor}</span>
      </div>
      {current.imageUrl ? (
        <div className="flex h-[240px] w-full items-center justify-center overflow-hidden bg-paper/50">
          <img
            src={current.imageUrl}
            alt={current.title}
            className="h-full w-full object-contain"
          />
        </div>
      ) : (
        <div className="bg-navy p-5 text-white">
          <p className="text-[10px] font-semibold tracking-[0.14em] text-gold uppercase">
            {current.sponsor}
          </p>
          <p className="headline mt-1 text-base font-bold text-white">{current.title}</p>
        </div>
      )}
      <figcaption className="px-3 py-2">
        <p className="truncate text-xs font-semibold text-navy group-hover:underline">
          {current.title}
        </p>
        <p className="truncate text-[11px] text-ink/55">{current.sponsor}</p>
      </figcaption>
    </figure>
  );

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {external ? (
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
      )}

      {ads.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5" role="tablist" aria-label={label}>
          {ads.map((ad, dotIndex) => (
            <button
              key={ad.id}
              type="button"
              role="tab"
              aria-selected={dotIndex === index}
              aria-label={`Sidebar ad ${dotIndex + 1} of ${ads.length}`}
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
