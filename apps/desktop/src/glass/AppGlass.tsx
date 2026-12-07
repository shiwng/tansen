import { useEffect, useState } from 'react';
import { useAppearance } from '@/state/appearance';
import { GlassLayer, type GlassLayerProps } from './glass-layer';

/**
 * The body of the glass, per theme: a light tint lifted slightly above what it
 * covers, never black. The kit's own default (0.6 of the surface colour, which
 * is black on a dark page) reads as glossy black plastic.
 */
const LIGHT_BODY = { colour: '#ffffff', amount: 0.38 };
const DARK_BODY = { colour: '#3a3a3c', amount: 0.42 };

/**
 * A rim that bends the light but does not draw a line around the surface: the
 * kit's own rim light and fresnel are strong enough to read as a white border.
 */
const EDGE = { rim: 0.5, fresnel: 0.55, saturation: 1.6 };

/** The theme chrome.ts wrote on the root, re-read when Settings or the OS changes it. */
function useDarkTheme(): boolean {
  const read = () => document.documentElement.dataset.theme === 'dark';
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const sync = () => setDark(read());
    const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)'): null;
    window.addEventListener('tansen:appearance', sync);
    media?.addEventListener('change', sync);
    sync();
    return () => {
      window.removeEventListener('tansen:appearance', sync);
      media?.removeEventListener('change', sync);
    };
  }, []);
  return dark;
}

/**
 * The app's one doorway to the copied glass layer: Appearance's Liquid Glass
 * switch and the theme's body. The body stays sharp (no frost) so the page
 * behind it is refracted, not blurred.
 */
export function AppGlass({ optics, tint,...props }: GlassLayerProps) {
  const on = useAppearance((s) => s.glass);
  const body = useDarkTheme() ? DARK_BODY: LIGHT_BODY;
  return (
    <GlassLayer {...props} disabled={!on} tint={tint ?? body.amount} optics={{...EDGE, tintColor: body.colour,...optics }} />
  );
}
