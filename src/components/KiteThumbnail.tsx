import React, { useId, useMemo } from 'react';
import type { KiteCustomizationConfig, KiteModelId } from '../game/kiteCustomization';
import { buildKiteThumbnailSvg } from '../game/kiteThumbnail';

interface KiteThumbnailProps {
  modelId: KiteModelId;
  customization: KiteCustomizationConfig;
  alt: string;
  className?: string;
}

export const KiteThumbnail: React.FC<KiteThumbnailProps> = ({
  modelId,
  customization,
  alt,
  className = 'w-14 h-14 object-contain pointer-events-none',
}) => {
  const uid = useId().replace(/:/g, '');
  const src = useMemo(() => {
    const svg = buildKiteThumbnailSvg(modelId, customization, `kt_${uid}`);
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }, [modelId, customization, uid]);

  return (
    <img
      src={src}
      alt={alt}
      data-testid={`kite-thumb-${modelId}`}
      data-custom-base={customization.silkBaseColor}
      data-classic-silk={String(customization.useClassicSilk)}
      data-shapes-count={customization.shapes.length}
      className={className}
    />
  );
};
