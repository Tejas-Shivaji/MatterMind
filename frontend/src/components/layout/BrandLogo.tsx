import React from 'react';

interface BrandLogoProps {
  size?: number;
  showText?: boolean;
  subtitle?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 32,
  showText = true,
  subtitle,
}) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="relative flex items-center justify-center rounded-lg border border-blue-500/30 bg-gradient-to-br from-blue-500/20 via-slate-900 to-violet-500/20 shadow-sm"
        style={{ width: size, height: size }}
      >
        <svg
          width={Math.round(size * 0.64)}
          height={Math.round(size * 0.64)}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z"
            stroke="#60A5FA"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M12 2.5V12M12 12L20.5 7.25M12 12L3.5 7.25M12 12V21.5"
            stroke="#A78BFA"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.1" fill="#3B82F6" />
        </svg>
      </div>
      {showText && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-base font-bold tracking-tight text-slate-100">
            MATTER<span className="text-blue-400">MIND</span>
          </span>
          {subtitle && (
            <span className="mt-0.5 text-[10px] font-medium uppercase tracking-widest text-slate-400">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
