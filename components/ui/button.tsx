import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[transform,background-color,color,border-color,box-shadow] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-[#B56532] text-[#FFFDF9] shadow-warm hover:bg-[#9E5629] active:translate-y-[0.5px]',
        roast:
          'bg-[#3D281A] text-[#FFFDF9] shadow-warm hover:bg-[#2A1C13] active:translate-y-[0.5px]',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90',
        outline:
          'border border-[#E6DDD0] bg-[#FFFDF9] text-[#2A1C13] shadow-warm hover:bg-[#F3ECE1] hover:text-[#2A1C13]',
        secondary:
          'bg-[#F3ECE1] text-[#3D281A] border border-[#E6DDD0]/70 hover:bg-[#EAE0D1]',
        ghost:
          'text-[#6B5344] hover:bg-[#F3ECE1] hover:text-[#2A1C13]',
        link:
          'text-[#B56532] underline-offset-4 hover:underline',
        success:
          'bg-[#4A6B50] text-[#FFFDF9] shadow-warm hover:bg-[#3E5B43]',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 rounded-md px-3 text-xs',
        lg: 'h-11 rounded-lg px-6 text-base',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
