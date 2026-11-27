import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { useApp } from '../../app/AppProvider';
import { SeasonalWeatherParticles } from './SeasonalWeatherParticles';
import { SeasonalWallpaperPattern } from './SeasonalWallpaperPattern';

interface SeasonalBackgroundProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  hideAtmosphere?: boolean;
}

/**
 * SeasonalBackground:
 * Renders the authentic seasonal atmosphere:
 * 1. Background color
 * 2. Top seasonal accent ambient glow bar
 * 3. Authentic Seasonal Wallpaper Pattern (Fruits, Flowers, Crops, Weather, Animals, Birds)
 * 4. Screen content (100% interactive, non-blocking)
 * 5. 60fps Hardware-Accelerated Animated Weather (Rain, Snow, Petals, Leaves, Clouds, Stars)
 *    Rendered in foreground overlay with pointerEvents="none" and zIndex: 9999 so it floats
 *    gracefully over all cards, inputs, and elements without intercepting any touches!
 */
export const SeasonalBackground: React.FC<SeasonalBackgroundProps> = ({
  children,
  style,
  hideAtmosphere = false,
}) => {
  const { colors } = useApp();

  return (
    <View style={[styles.root, { backgroundColor: colors.background }, style]}>
      {/* Top seasonal accent ambient glow bar */}
      {!hideAtmosphere ? (
        <View
          style={[
            styles.topSeasonalGlow,
            { backgroundColor: colors.primary, opacity: colors.isDark ? 0.7 : 0.95 },
          ]}
          pointerEvents="none"
        />
      ) : null}

      {/* Authentic Seasonal Wallpaper Pattern (Fruit, Flower, Crop, Animal, Bird, Weather) */}
      {!hideAtmosphere ? <SeasonalWallpaperPattern /> : null}

      {/* Screen Content - 100% interactive, zero blocking */}
      <View style={styles.contentWrap}>
        {children}
      </View>

      {/* 60fps Animated Seasonal Weather Overlay (Clouds, Snow, Rain, Petals, Leaves, Stars) */}
      {!hideAtmosphere ? (
        <View style={styles.weatherOverlay} pointerEvents="none">
          <SeasonalWeatherParticles />
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  contentWrap: {
    flex: 1,
    zIndex: 1,
  },
  topSeasonalGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    zIndex: 0,
  },
  weatherOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
  },
});
