interface LogoIconProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const LOGO_SRC = '/assets/aistudio/image.png_50c373d7.png';

const SIZE_MAP = {
  sm: 'h-8 w-8',
  md: 'h-9 w-9',
  lg: 'h-10 w-10',
} as const;

export function LogoIcon({ size = 'md', className = '' }: LogoIconProps) {
  return (
    <span
      className={`relative block shrink-0 overflow-hidden rounded-sm bg-white ${SIZE_MAP[size]} ${className}`}
    >
      <img
        src={LOGO_SRC}
        alt="നയനം logo"
        className="pointer-events-none absolute -top-[16%] -left-[5%] h-[172%] w-auto max-w-none select-none"
      />
    </span>
  );
}

interface BrandMarkProps {
  tone?: 'dark' | 'light';
}

export function BrandMark({ tone = 'dark' }: BrandMarkProps) {
  const textColor = tone === 'light' ? 'text-white' : 'text-navy';

  return (
    <span className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap">
      <LogoIcon size="sm" />
      <span
        className={`text-[22px] font-bold leading-none ${textColor}`}
        style={{ fontFamily: 'var(--font-body)' }}
      >
        നയനം
      </span>
    </span>
  );
}
