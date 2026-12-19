import { useFonts } from 'expo-font';

/**
 * Loads the bundled font. Never gates rendering: if it is slow or fails, text shows in the system font
 * (the web font stack in theme.ts) and swaps when the file arrives. On the web the service worker keeps the
 * files for offline starts.
 */
export function useBrandFonts() {
  const [loaded, error] = useFonts({
    'FamiljenGrotesk-Regular': require('../../assets/fonts/FamiljenGrotesk-Regular.ttf'),
    'FamiljenGrotesk-SemiBold': require('../../assets/fonts/FamiljenGrotesk-SemiBold.ttf'),
    'FamiljenGrotesk-Bold': require('../../assets/fonts/FamiljenGrotesk-Bold.ttf'),
  });
  if (error) console.warn('font did not load, using the system font', error);
  return loaded;
}
