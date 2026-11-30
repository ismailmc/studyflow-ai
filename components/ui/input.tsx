import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-10 w-full rounded-lg border border-[#E6DDD0] bg-[#FFFDF9] px-3.5 py-2 text-sm text-[#2A1C13] shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-[#2A1C13] placeholder:text-[#6B5344]/65 focus-visible:border-[#B56532] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B56532]/25 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export { Input };
