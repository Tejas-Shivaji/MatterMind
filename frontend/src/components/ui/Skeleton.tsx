import React from 'react';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div className={`animate-pulse rounded-md bg-white/5 ${className}`} />
);

export const CardSkeleton: React.FC = () => (
  <div className="mm-panel rounded-xl p-4 space-y-3">
    <SkeletonBlock className="h-36 w-full rounded-lg" />
    <SkeletonBlock className="h-4 w-2/3" />
    <SkeletonBlock className="h-3 w-full" />
    <div className="flex gap-2 pt-1">
      <SkeletonBlock className="h-6 w-20" />
      <SkeletonBlock className="h-6 w-16" />
    </div>
  </div>
);
