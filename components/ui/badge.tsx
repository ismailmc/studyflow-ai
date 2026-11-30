import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
  {
    variants: {
      variant: {
        default:
          'border-transparent bg-[#B56532] text-[#FFFDF9] hover:bg-[#9E5629]',
        secondary:
          'border-[#E6DDD0] bg-[#F3ECE1] text-[#3D281A] hover:bg-[#EAE0D1]',
        outline:
          'border-[#E6DDD0] bg-[#FFFDF9] text-[#6B5344]',
        success:
          'border-[#4A6B50]/25 bg-[#F1F5F0] text-[#4A6B50]',
        roast:
          'border-transparent bg-[#3D281A] text-[#FFFDF9]',
        destructive:
          'border-transparent bg-destructive/15 text-destructive',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
