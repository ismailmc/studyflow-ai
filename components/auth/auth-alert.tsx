import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AuthAlertProps {
  variant?: 'error' | 'success' | 'info';
  title?: string;
  message: string;
  className?: string;
}

export function AuthAlert({
  variant = 'error',
  title,
  message,
  className,
}: AuthAlertProps) {
  const styles = {
    error: {
      wrapper: 'border-[#E5B8B0] bg-[#FDF3F1] text-[#8A2619]',
      icon: <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2D20]" />,
    },
    success: {
      wrapper: 'border-[#C6D8C8] bg-[#F1F5F0] text-[#2F4B34]',
      icon: <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4A6B50]" />,
    },
    info: {
      wrapper: 'border-[#E6DDD0] bg-[#F3ECE1]/80 text-[#3D281A]',
      icon: <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B56532]" />,
    },
  }[variant];

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm leading-relaxed',
        styles.wrapper,
        className
      )}
    >
      {styles.icon}
      <div className="space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <p>{message}</p>
      </div>
    </div>
  );
}
