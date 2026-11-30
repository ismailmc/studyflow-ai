import * as React from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description: string;
  badge?: string;
  actionLabel?: string;
  actionHref?: string;
  secondaryActionLabel?: string;
  secondaryActionHref?: string;
}

export function ShellPageHeader({
  eyebrow,
  title,
  description,
  badge,
  actionLabel,
  actionHref,
  secondaryActionLabel,
  secondaryActionHref,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-[#E6DDD0] pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-medium uppercase tracking-[0.08em] text-[#B56532]">
            {eyebrow}
          </span>
          {badge && (
            <Badge variant="secondary" className="text-[11px]">
              {badge}
            </Badge>
          )}
        </div>
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#2A1C13] sm:text-3xl">
          {title}
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-[#6B5344] sm:text-base">
          {description}
        </p>
      </div>

      {(actionLabel && actionHref) || (secondaryActionLabel && secondaryActionHref) ? (
        <div className="flex flex-wrap items-center gap-2.5">
          {secondaryActionLabel && secondaryActionHref && (
            <Button asChild variant="outline">
              <Link href={secondaryActionHref}>{secondaryActionLabel}</Link>
            </Button>
          )}
          {actionLabel && actionHref && (
            <Button asChild>
              <Link href={actionHref}>
                <span>{actionLabel}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

interface EmptyWorkspaceStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  primaryLabel?: string;
  primaryHref?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  footnote?: string;
  className?: string;
}

export function EmptyWorkspaceState({
  icon: Icon,
  title,
  description,
  primaryLabel,
  primaryHref,
  secondaryLabel,
  secondaryHref,
  footnote,
  className,
}: EmptyWorkspaceStateProps) {
  return (
    <Card className={cn('border-dashed border-[#E6DDD0] bg-[#FFFDF9]/95', className)}>
      <CardContent className="flex flex-col items-center justify-center px-6 py-12 text-center sm:py-16">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E6DDD0] bg-[#F3ECE1] text-[#B56532] shadow-warm">
          <Icon className="h-6 w-6" />
        </div>
        <h3 className="font-serif text-xl font-semibold text-[#2A1C13]">
          {title}
        </h3>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#6B5344]">
          {description}
        </p>
        {(primaryLabel && primaryHref) || (secondaryLabel && secondaryHref) ? (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {primaryLabel && primaryHref && (
              <Button asChild>
                <Link href={primaryHref}>
                  <span>{primaryLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            )}
            {secondaryLabel && secondaryHref && (
              <Button asChild variant="outline">
                <Link href={secondaryHref}>{secondaryLabel}</Link>
              </Button>
            )}
          </div>
        ) : null}
        {footnote && (
          <p className="mt-5 font-mono text-xs text-[#6B5344]/85">{footnote}</p>
        )}
      </CardContent>
    </Card>
  );
}

interface FeaturePillarCardProps {
  icon: LucideIcon;
  title: string;
  summary: string;
  meta?: string;
}

export function FeaturePillarCard({
  icon: Icon,
  title,
  summary,
  meta,
}: FeaturePillarCardProps) {
  return (
    <Card className="bg-[#FFFDF9] transition-shadow hover:shadow-warm-md">
      <CardHeader className="pb-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6DDD0] bg-[#F3ECE1] text-[#3D281A]">
            <Icon className="h-4 w-4 text-[#B56532]" />
          </div>
          {meta && (
            <span className="font-mono text-[11px] text-[#6B5344]">{meta}</span>
          )}
        </div>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription className="leading-relaxed">{summary}</CardDescription>
      </CardHeader>
    </Card>
  );
}
