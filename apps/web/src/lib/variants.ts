import { DEFAULT_VARIANT, VARIANTS, type VariantId } from '@trombone-synth/contracts';

export type Size = (typeof VARIANTS)[number]['size'];
export type Training = (typeof VARIANTS)[number]['training'];

const byId = new Map(VARIANTS.map((variant) => [variant.id, variant]));

/** The variant made of a size and a training length. */
export function variantOf(size: Size, training: Training): VariantId {
  return (
    VARIANTS.find((variant) => variant.size === size && variant.training === training)?.id ??
    DEFAULT_VARIANT
  );
}

export const sizeOf = (variant: VariantId): Size => byId.get(variant)?.size ?? 'default';
export const trainingOf = (variant: VariantId): Training =>
  byId.get(variant)?.training ?? 'default';

/** How a variant other than the default is named after the model: "larger, trained longer". */
export function variantName(variant: VariantId): string | undefined {
  const parts = [
    sizeOf(variant) === 'larger' ? 'larger' : undefined,
    trainingOf(variant) === 'longer' ? 'trained longer' : undefined,
  ].filter((part) => part !== undefined);
  return parts.length > 0 ? parts.join(', ') : undefined;
}
