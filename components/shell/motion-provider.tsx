'use client';

import * as React from 'react';
import { MotionConfig } from 'framer-motion';

interface MotionProviderProps {
  children: React.ReactNode;
}

/**
 * Global Framer Motion configuration respecting the user's
 * prefers-reduced-motion OS/browser accessibility setting.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
