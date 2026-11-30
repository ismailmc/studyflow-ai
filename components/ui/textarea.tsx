import * as React from 'react';
import { cn } from '@/lib/utils';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[96px] w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3.5 py-2.5 text-sm text-[#2A1C13] shadow-sm transition-colors placeholder:text-[#6B5344]/65 focus-visible:border-[#B56532] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B56532]/25 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
);

Textarea.displayName = 'StudyFlowTextarea';
