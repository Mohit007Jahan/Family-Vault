import { useWindowDimensions, PixelRatio, Platform } from 'react-native';

const BASE_WIDTH = 375;
const BASE_HEIGHT = 812;

export interface ResponsiveMetrics {
  width: number;
  height: number;
  scaleFactor: number;
  fontScale: number;
  isSmallScreen: boolean;
  isMediumScreen: boolean;
  isLargeScreen: boolean;
  isTablet: boolean;
  isLandscape: boolean;
  scale: (size: number) => number;
  verticalScale: (size: number) => number;
  moderateScale: (size: number, factor?: number) => number;
  fontSize: (size: number) => number;
  cardWidth: (columns?: number, horizontalPadding?: number, gap?: number) => number;
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    xxl: number;
  };
  radius: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    full: number;
  };
}

/**
 * useResponsive Hook
 * Provides high-performance reactive screen dimension metrics,
 * scaling utilities, and device form factor detection that automatically
 * updates on orientation change, window resizing, and foldable unfolding.
 */
export const useResponsive = (): ResponsiveMetrics => {
  const { width, height, fontScale } = useWindowDimensions();

  const minDimension = Math.min(width, height);
  const maxDimension = Math.max(width, height);

  const isSmallScreen = width < 360;
  const isMediumScreen = width >= 360 && width < 420;
  const isLargeScreen = width >= 420 && width < 600;
  const isTablet = minDimension >= 600;
  const isLandscape = width > height;

  // Scale based on 375pt baseline
  const scale = (size: number): number => {
    const raw = (width / BASE_WIDTH) * size;
    return Math.round(PixelRatio.roundToNearestPixel(raw));
  };

  const verticalScale = (size: number): number => {
    const raw = (height / BASE_HEIGHT) * size;
    return Math.round(PixelRatio.roundToNearestPixel(raw));
  };

  const moderateScale = (size: number, factor = 0.5): number => {
    const raw = size + (scale(size) - size) * factor;
    return Math.round(PixelRatio.roundToNearestPixel(raw));
  };

  // Clamps font scaling to avoid text wrapping breakages while remaining accessible
  const fontSize = (size: number): number => {
    const base = moderateScale(size, 0.35);
    // Limit fontScale multiplier to max 1.35x to preserve UI integrity on extreme OS settings
    const clampedFontScale = Math.min(fontScale, 1.35);
    return Math.round(base * (clampedFontScale / fontScale));
  };

  const cardWidth = (columns = 1, horizontalPadding = 32, gap = 12): number => {
    const totalGaps = (columns - 1) * gap;
    const available = width - horizontalPadding - totalGaps;
    return Math.floor(available / columns);
  };

  return {
    width,
    height,
    scaleFactor: width / BASE_WIDTH,
    fontScale,
    isSmallScreen,
    isMediumScreen,
    isLargeScreen,
    isTablet,
    isLandscape,
    scale,
    verticalScale,
    moderateScale,
    fontSize,
    cardWidth,
    spacing: {
      xs: moderateScale(4, 0.3),
      sm: moderateScale(8, 0.3),
      md: moderateScale(12, 0.3),
      lg: moderateScale(16, 0.3),
      xl: moderateScale(24, 0.3),
      xxl: moderateScale(32, 0.3),
    },
    radius: {
      xs: 4,
      sm: 8,
      md: 12,
      lg: 16,
      xl: 24,
      full: 9999,
    },
  };
};

/**
 * Pure helper for non-component contexts (defaulting to standard 375dp)
 */
export const defaultScale = (size: number, factor = 0.5): number => size;
