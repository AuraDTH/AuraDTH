import React, { useState } from 'react';
import { Tv } from 'lucide-react';

interface ChannelLogoProps {
  src: string | null;
  name: string;
  available: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const ChannelLogo: React.FC<ChannelLogoProps> = ({
  src,
  name,
  available,
  size = 'md',
}) => {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-14 h-14 text-base'
        : 'w-11 h-11 text-sm';

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  if (!src || failed) {
    return (
      <div
        className={`${dims} shrink-0 rounded-lg flex items-center justify-center font-semibold border ${
          available
            ? 'bg-slate-800/90 border-slate-700/80 text-slate-200'
            : 'bg-slate-900/60 border-slate-800/70 text-slate-500'
        }`}
        aria-hidden="true"
      >
        {initials || <Tv className="w-4 h-4" />}
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 rounded-lg overflow-hidden flex items-center justify-center p-1 border ${
        available
          ? 'bg-slate-900 border-slate-700/80'
          : 'bg-slate-950/60 border-slate-800/60 grayscale opacity-60'
      }`}
    >
      <img
        src={src}
        alt={`${name} logo`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="max-w-full max-h-full object-contain"
      />
    </div>
  );
};
