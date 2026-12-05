import React, { useEffect, useRef, useState } from 'react';

interface HsvColor {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

export function normalizeHex(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[0] + cleaned[0];
    const g = cleaned[1] + cleaned[1];
    const b = cleaned[2] + cleaned[2];
    return `#${r}${g}${b}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toLowerCase();
  }
  return '#f8fafc';
}

export function hexToHsv(hex: string): HsvColor {
  const norm = normalizeHex(hex);
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d > 1e-6) {
    if (max === r) {
      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    } else if (max === g) {
      h = ((b - r) / d + 2) * 60;
    } else {
      h = ((r - g) / d + 4) * 60;
    }
  }
  const s = max <= 1e-6 ? 0 : d / max;
  return { h, s, v: max };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const val = Math.max(0, Math.min(1, v));

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c; g = x; b = 0;
  } else if (hue < 120) {
    r = x; g = c; b = 0;
  } else if (hue < 180) {
    r = 0; g = c; b = x;
  } else if (hue < 240) {
    r = 0; g = x; b = c;
  } else if (hue < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  const toByte = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

interface ColorPickerFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  quickColors: string[];
  testId: string;
  defaultOpen?: boolean;
}

export const ColorPickerField: React.FC<ColorPickerFieldProps> = ({
  label,
  value,
  onChange,
  quickColors,
  testId,
  defaultOpen = false,
}) => {
  const normalized = normalizeHex(value);
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(normalized));
  const [hexDraft, setHexDraft] = useState(normalized);

  const svPadRef = useRef<HTMLDivElement>(null);
  const hueBarRef = useRef<HTMLDivElement>(null);
  const hsvRef = useRef<HsvColor>(hsv);
  hsvRef.current = hsv;

  // Sync external value changes (Undo/Redo, quick presets, switching selected shape)
  useEffect(() => {
    const nextNorm = normalizeHex(value);
    setHexDraft(nextNorm);
    const currentFromHsv = hsvToHex(hsv.h, hsv.s, hsv.v);
    if (currentFromHsv !== nextNorm) {
      const parsed = hexToHsv(nextNorm);
      // Preserve existing hue when pure white/gray/black is selected so hue slider doesn't jump to red
      setHsv((prev) => ({
        h: parsed.s < 0.01 ? prev.h : parsed.h,
        s: parsed.s,
        v: parsed.v,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const applyHsv = (nextH: number, nextS: number, nextV: number) => {
    const next: HsvColor = {
      h: Math.max(0, Math.min(359.9, nextH)),
      s: Math.max(0, Math.min(1, nextS)),
      v: Math.max(0, Math.min(1, nextV)),
    };
    hsvRef.current = next;
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexDraft(hex);
    onChange(hex);
  };

  const updateSvFromClient = (clientX: number, clientY: number) => {
    const pad = svPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    applyHsv(hsvRef.current.h, s, v);
  };

  const updateHueFromClient = (clientX: number) => {
    const bar = hueBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    if (rect.width <= 0) return;
    const h = Math.max(0, Math.min(359.9, ((clientX - rect.left) / rect.width) * 360));
    applyHsv(h, hsvRef.current.s, hsvRef.current.v);
  };

  const startDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    handler: (cx: number, cy: number) => void,
  ) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic PointerEvents or browsers without pointerId tracking fall back to window listeners
    }
    handler(e.clientX, e.clientY);
    const onWinMove = (ev: PointerEvent) => handler(ev.clientX, ev.clientY);
    const onWinUp = () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
  };

  const hueHex = hsvToHex(hsv.h, 1, 1);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-[#FFFBEB]">{label}:</span>

        <button
          type="button"
          data-testid={testId}
          aria-expanded={isOpen}
          onClick={() => setIsOpen((o) => !o)}
          className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] border border-[#475569] hover:border-[#EAB308] text-xs font-bold text-white cursor-pointer"
        >
          <span
            className="w-5 h-5 rounded border border-white/50 shadow-inner shrink-0"
            style={{ backgroundColor: normalized }}
          />
          <span className="font-mono uppercase text-[11px] text-[#FDE68A]">{normalized}</span>
          <span className="text-[10px] text-[#94A3B8]">{isOpen ? '▲ Fechar' : '▼ Paleta'}</span>
        </button>

        {/* Quick Preset Swatches */}
        <div className="flex flex-wrap items-center gap-1">
          {quickColors.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`${label} ${hex}`}
              onClick={() => {
                const norm = normalizeHex(hex);
                setHsv(hexToHsv(norm));
                setHexDraft(norm);
                onChange(norm);
              }}
              style={{ backgroundColor: hex }}
              className={`w-5 h-5 rounded border cursor-pointer ${
                normalized === normalizeHex(hex)
                  ? 'border-white ring-2 ring-[#EAB308]'
                  : 'border-[#475569]'
              }`}
            />
          ))}
        </div>
      </div>

      {isOpen && (
        <div
          data-testid={`${testId}-panel`}
          className="p-2.5 rounded-xl bg-[#0B131E] border border-[#334155] space-y-2.5 shadow-inner"
        >
          {/* 2D Saturation / Brightness Gradient Pad */}
          <div
            ref={svPadRef}
            data-testid={`${testId}-sv-pad`}
            onPointerDown={(e) => startDrag(e, updateSvFromClient)}
            className="relative w-full h-32 rounded-lg border border-[#475569] cursor-crosshair select-none touch-none overflow-hidden"
            style={{
              backgroundColor: hueHex,
              backgroundImage:
                'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)',
            }}
          >
            <div
              className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_#0f172a] pointer-events-none"
              style={{
                left: `${hsv.s * 100}%`,
                top: `${(1 - hsv.v) * 100}%`,
                backgroundColor: normalized,
              }}
            />
          </div>

          {/* 360° Hue Rainbow Slider */}
          <div
            ref={hueBarRef}
            data-testid={`${testId}-hue-bar`}
            onPointerDown={(e) => startDrag(e, (cx) => updateHueFromClient(cx))}
            className="relative w-full h-4 rounded-full border border-[#475569] cursor-ew-resize select-none touch-none"
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
          >
            <div
              className="absolute top-1/2 w-3.5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_2px_#000] pointer-events-none"
              style={{
                left: `${(hsv.h / 360) * 100}%`,
                backgroundColor: hueHex,
              }}
            />
          </div>

          {/* Hex Input + Live Selected Preview */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div
                className="w-7 h-7 rounded-md border border-white/60 shrink-0"
                style={{ backgroundColor: normalized }}
              />
              <input
                type="text"
                data-testid={`${testId}-hex`}
                value={hexDraft}
                maxLength={7}
                onChange={(e) => {
                  const val = e.target.value;
                  setHexDraft(val);
                  if (/^#?[0-9a-fA-F]{6}$/.test(val.trim())) {
                    const norm = normalizeHex(val);
                    setHsv(hexToHsv(norm));
                    onChange(norm);
                  }
                }}
                onBlur={() => setHexDraft(normalized)}
                className="w-24 px-2 py-1 rounded bg-[#162230] border border-[#475569] text-xs font-mono uppercase text-[#FFFBEB] focus:outline-none focus:border-[#EAB308]"
              />
            </div>
            <span className="text-[10px] font-semibold text-[#94A3B8]">
              Arraste no quadro para misturar em tempo real
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
