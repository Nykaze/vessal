import { useWindowDimensions } from 'react-native';

export const TABLET_BREAKPOINT = 720;

export function useBreakpoint() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= TABLET_BREAKPOINT;
  const isLandscape = width > height;
  const isCompactPhone = width < 380;

  return { width, height, isTablet, isLandscape, isCompactPhone };
}
