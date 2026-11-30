import * as React from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-lg bg-[#F3ECE1] border border-[#E6DDD0]/50',
        className
      )}
      {...props}
    />
  );
}
