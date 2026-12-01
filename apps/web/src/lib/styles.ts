/** The app's shared class names: the focus ring, and the button styles. */

const FOCUS =
  'outline-none data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-accent';

const VARIANTS = {
  primary:
    'bg-accent text-accent-ink shadow-sm data-[hovered]:brightness-110 data-[pressed]:brightness-95',
  secondary:
    'border border-line bg-surface text-ink data-[hovered]:bg-surface-muted data-[pressed]:bg-surface-muted',
  quiet: 'text-ink-muted data-[hovered]:bg-surface-muted data-[hovered]:text-ink',
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

export const buttonClass = (variant: ButtonVariant = 'secondary') =>
  `inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-[background-color,filter] select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 ${FOCUS} ${VARIANTS[variant]}`;

export const focusRing = FOCUS;
