'use client';

import type { ReactNode } from 'react';
import { Button as AriaButton, type ButtonProps } from 'react-aria-components';

import { buttonClass, type ButtonVariant } from '../lib/styles';

/** A button in one of the app's styles. */
export function Button({
  variant,
  className = '',
  ...props
}: Readonly<ButtonProps & { variant?: ButtonVariant; className?: string }>) {
  return <AriaButton {...props} className={`${buttonClass(variant)} ${className}`} />;
}

/** A raised panel. */
export function Card({
  children,
  className = '',
}: Readonly<{ children: ReactNode; className?: string }>) {
  return (
    <div className={`rounded-2xl border border-line bg-surface shadow-sm ${className}`}>
      {children}
    </div>
  );
}

/** A spinning ring for work in progress; motion stops for those who ask for less. */
export function Spinner({ className = 'size-4' }: Readonly<{ className?: string }>) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none ${className}`}
    />
  );
}
