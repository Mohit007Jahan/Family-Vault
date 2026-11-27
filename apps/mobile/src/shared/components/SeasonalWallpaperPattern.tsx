import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { useApp } from '../../app/AppProvider';
import { ThemeId } from '@familyvault/shared-types';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

/**
 * ThemeGeometricArt:
 * Renders distinct, authentic structural geometric artwork for each theme design:
 * - Hemonto: Traditional Bengali Folk Alpana diamond braid lattices
 * - Borsha: Concentric water ripple waves and aquatic droplets
 * - Grishsho: Solar radiant sunburst arcs and terracotta geometry
 * - Shorot: Floating pillowed cloud silhouettes and tranquil azure shapes
 * - Sheet: Crystalline 8-pointed ice star snowflakes & frosted lattices
 * - Boshonto: Flowing curved floral petal vines and organic flourishes
 * - Light: Architectural Swiss drafting dot-matrix grid
 * - Dark: Celestial constellation stellar points & star links
 * - AMOLED: Cyberpunk circuit grid lines & neon corner keylines
 */
const ThemeGeometricArt: React.FC<{ styleKey: string; primary: string; isDark: boolean }> = ({
  styleKey,
  primary,
  isDark,
}) => {
  const strokeColor = primary + (isDark ? '30' : '22');
  const fillColor = primary + (isDark ? '14' : '0D');

  switch (styleKey) {
    case 'nabanna_alpana': // Bengali Folk Alpana: Traditional diamond lattice & grain motifs
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Top-Right Alpana Diamond Cluster */}
          <View style={[styles.alpanaDiamond, { top: 60, right: -25, width: 90, height: 90, borderColor: strokeColor }]} />
          <View style={[styles.alpanaDiamond, { top: 75, right: -10, width: 60, height: 60, borderColor: strokeColor, backgroundColor: fillColor }]} />
          <View style={[styles.alpanaDiamond, { top: 90, right: 5, width: 30, height: 30, borderColor: strokeColor }]} />

          {/* Center-Left Folk Alpana Diamond Motif */}
          <View style={[styles.alpanaDiamond, { top: SCREEN_HEIGHT * 0.42, left: -30, width: 100, height: 100, borderColor: strokeColor }]} />
          <View style={[styles.alpanaDiamond, { top: SCREEN_HEIGHT * 0.42 + 18, left: -12, width: 64, height: 64, borderColor: strokeColor, backgroundColor: fillColor }]} />

          {/* Bottom-Right Alpana Floor Motif */}
          <View style={[styles.alpanaDiamond, { bottom: 80, right: 20, width: 80, height: 80, borderColor: strokeColor }]} />
          <View style={[styles.alpanaDiamond, { bottom: 95, right: 35, width: 50, height: 50, borderColor: strokeColor, backgroundColor: fillColor }]} />
        </View>
      );

    case 'monsoon_droplet': // Monsoon: Expanding water ripple rings
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Ripple 1: Upper Right */}
          <View style={[styles.rippleRing, { top: 70, right: -40, width: 180, height: 180, borderRadius: 90, borderColor: strokeColor }]} />
          <View style={[styles.rippleRing, { top: 110, right: 0, width: 100, height: 100, borderRadius: 50, borderColor: strokeColor }]} />
          <View style={[styles.rippleRing, { top: 140, right: 30, width: 40, height: 40, borderRadius: 20, borderColor: strokeColor, backgroundColor: fillColor }]} />

          {/* Ripple 2: Lower Left */}
          <View style={[styles.rippleRing, { bottom: 110, left: -60, width: 220, height: 220, borderRadius: 110, borderColor: strokeColor }]} />
          <View style={[styles.rippleRing, { bottom: 150, left: -20, width: 140, height: 140, borderRadius: 70, borderColor: strokeColor }]} />
          <View style={[styles.rippleRing, { bottom: 185, left: 15, width: 70, height: 70, borderRadius: 35, borderColor: strokeColor, backgroundColor: fillColor }]} />
        </View>
      );

    case 'solar_terracotta': // Summer: Radiant sunburst quadrant arcs
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Top-Right Radiant Sun Arcs */}
          <View style={[styles.solarArc, { top: -60, right: -60, width: 240, height: 240, borderRadius: 120, borderColor: strokeColor }]} />
          <View style={[styles.solarArc, { top: -30, right: -30, width: 180, height: 180, borderRadius: 90, borderColor: strokeColor }]} />
          <View style={[styles.solarArc, { top: 0, right: 0, width: 120, height: 120, borderRadius: 60, borderColor: strokeColor, backgroundColor: fillColor }]} />

          {/* Bottom-Left Sunburst Ray */}
          <View style={[styles.solarArc, { bottom: -50, left: -50, width: 200, height: 200, borderRadius: 100, borderColor: strokeColor }]} />
          <View style={[styles.solarArc, { bottom: -20, left: -20, width: 140, height: 140, borderRadius: 70, borderColor: strokeColor, backgroundColor: fillColor }]} />
        </View>
      );

    case 'autumn_cloud': // Autumn: Floating tranquil cloud pills
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Cloud 1: Upper Left */}
          <View style={[styles.cloudPill, { top: 90, left: 20, width: 130, height: 42, borderRadius: 21, backgroundColor: fillColor, borderColor: strokeColor }]} />
          <View style={[styles.cloudPill, { top: 76, left: 50, width: 64, height: 36, borderRadius: 18, backgroundColor: fillColor }]} />

          {/* Cloud 2: Mid-Right */}
          <View style={[styles.cloudPill, { top: SCREEN_HEIGHT * 0.38, right: 15, width: 150, height: 46, borderRadius: 23, backgroundColor: fillColor, borderColor: strokeColor }]} />
          <View style={[styles.cloudPill, { top: SCREEN_HEIGHT * 0.38 - 14, right: 50, width: 75, height: 40, borderRadius: 20, backgroundColor: fillColor }]} />

          {/* Cloud 3: Lower Left */}
          <View style={[styles.cloudPill, { bottom: 140, left: 30, width: 140, height: 44, borderRadius: 22, backgroundColor: fillColor, borderColor: strokeColor }]} />
        </View>
      );

    case 'winter_frost': // Winter: Geometric 8-pointed crystalline stars
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Star 1: Top Right */}
          <View style={[styles.frostStarWrap, { top: 90, right: 40 }]}>
            <View style={[styles.frostSquare, { borderColor: strokeColor }]} />
            <View style={[styles.frostSquare, { borderColor: strokeColor, transform: [{ rotate: '45deg' }] }]} />
          </View>

          {/* Star 2: Mid Left */}
          <View style={[styles.frostStarWrap, { top: SCREEN_HEIGHT * 0.45, left: 35 }]}>
            <View style={[styles.frostSquare, { width: 50, height: 50, borderColor: strokeColor }]} />
            <View style={[styles.frostSquare, { width: 50, height: 50, borderColor: strokeColor, transform: [{ rotate: '45deg' }] }]} />
          </View>

          {/* Star 3: Bottom Right */}
          <View style={[styles.frostStarWrap, { bottom: 120, right: 50 }]}>
            <View style={[styles.frostSquare, { width: 44, height: 44, borderColor: strokeColor }]} />
            <View style={[styles.frostSquare, { width: 44, height: 44, borderColor: strokeColor, transform: [{ rotate: '45deg' }] }]} />
          </View>
        </View>
      );

    case 'spring_floral': // Spring: Organic blooming petal curves & vines
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Petal Loop 1: Upper Right */}
          <View style={[styles.floralPetal, { top: 70, right: 20, borderColor: strokeColor, backgroundColor: fillColor, transform: [{ rotate: '25deg' }] }]} />
          <View style={[styles.floralPetal, { top: 95, right: 45, borderColor: strokeColor, transform: [{ rotate: '-35deg' }] }]} />

          {/* Petal Loop 2: Lower Left */}
          <View style={[styles.floralPetal, { bottom: 130, left: 25, borderColor: strokeColor, backgroundColor: fillColor, transform: [{ rotate: '45deg' }] }]} />
          <View style={[styles.floralPetal, { bottom: 105, left: 50, borderColor: strokeColor, transform: [{ rotate: '-15deg' }] }]} />
        </View>
      );

    case 'clean_minimal': // Swiss Minimalist: Precision architectural dot-matrix
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {[0.16, 0.34, 0.52, 0.70, 0.88].map((yPct, ri) => (
            <View key={ri} style={[styles.dotRow, { top: SCREEN_HEIGHT * yPct }]}>
              {[0.15, 0.38, 0.62, 0.85].map((xPct, ci) => (
                <View key={ci} style={[styles.gridDot, { left: SCREEN_WIDTH * xPct, backgroundColor: strokeColor }]} />
              ))}
            </View>
          ))}
        </View>
      );

    case 'midnight_glass': // Midnight Dark: Star constellation stellar points
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={[styles.constellationDot, { top: 110, right: 70, backgroundColor: primary }]} />
          <View style={[styles.constellationDot, { top: 140, right: 120, backgroundColor: strokeColor }]} />
          <View style={[styles.constellationLine, { top: 125, right: 75, width: 55, backgroundColor: strokeColor, transform: [{ rotate: '30deg' }] }]} />

          <View style={[styles.constellationDot, { top: SCREEN_HEIGHT * 0.48, left: 60, backgroundColor: primary }]} />
          <View style={[styles.constellationDot, { top: SCREEN_HEIGHT * 0.48 + 35, left: 110, backgroundColor: strokeColor }]} />
          <View style={[styles.constellationLine, { top: SCREEN_HEIGHT * 0.48 + 18, left: 65, width: 55, backgroundColor: strokeColor, transform: [{ rotate: '35deg' }] }]} />
        </View>
      );

    case 'cyber_amoled': // Cyberpunk: Neon circuit grid brackets
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Top-Right Neon Bracket */}
          <View style={[styles.circuitBracket, { top: 60, right: 20, borderTopWidth: 2, borderRightWidth: 2, borderColor: strokeColor }]} />
          <View style={[styles.circuitNode, { top: 58, right: 82, backgroundColor: primary }]} />

          {/* Bottom-Left Neon Bracket */}
          <View style={[styles.circuitBracket, { bottom: 100, left: 20, borderBottomWidth: 2, borderLeftWidth: 2, borderColor: strokeColor }]} />
          <View style={[styles.circuitNode, { bottom: 98, left: 82, backgroundColor: primary }]} />
        </View>
      );

    default:
      return null;
  }
};

/**
 * SeasonalWallpaperPattern:
 * Distinct, artistic watermark wallpaper motif pattern rendered directly
 * in the background canvas of every screen (chat wallpaper style).
 * Displays authentic fruits, flowers, crops, weather, animals, birds, and
 * geometric art of Bangladesh's Six Seasons (ষড়ঋতু) and classic themes.
 *
 * Rendered at subtle, non-distracting opacity so motifs and art are clearly
 * visible and festive while maintaining 100% text readability.
 * Strictly non-interactive (pointerEvents="none").
 */
export const SeasonalWallpaperPattern: React.FC = () => {
  const { themeId, colors } = useApp();

  const motifs = useMemo(() => {
    switch (themeId) {
      case ThemeId.SHEET: // Winter: Frost, Orange, Marigold, Duck, Sheep, Pitha, Crop, Pine
        return ['❄️', '🍊', '🌻', '🦆', '🐑', '🥟', '🌾', '🌲'];

      case ThemeId.BORSHA: // Monsoon: Rain, Kadamba, Peacock, River Hilsa, Lotus, Boat, Pat Crop, Jam fruit
        return ['🌧️', '🌸', '🦚', '🐟', '🪷', '⛵', '🌾', '🫐'];

      case ThemeId.BOSHONTO: // Spring: Palash blossom, Butterfly, Fresh leaves, Shimul, Coconut, Cuckoo, Crop, Bee
        return ['🌸', '🦋', '🍃', '🌺', '🥥', '🦜', '🌾', '🐝'];

      case ThemeId.SHOROT: // Autumn: Kashful, Shiuli flower, White cloud, Crane, Grapefruit, Rabbit, Reed, Autumn leaf
        return ['🌾', '🌼', '☁️', '🕊️', '🍈', '🐇', '🌿', '🍂'];

      case ThemeId.HEMONTO: // Late Autumn: Golden paddy, Date honey, Mustard bloom, Doel, Amber leaf, Deer, Pitha bowl
        return ['🌾', '🍯', '🌻', '🐦', '🍂', '🍁', '🦌', '🥣'];

      case ThemeId.GRISHSHO: // Summer: Radiant sun, Mango, Krishnachura, Eagle, Squirrel, Watermelon, Boro paddy, Kite
        return ['☀️', '🥭', '🌺', '🦅', '🐿️', '🍉', '🌾', '🪁'];

      case ThemeId.DARK:
      case ThemeId.AMOLED: // Night Sky: Crescent moon, Night owl, Twinkling star, Sparkle, Nebula, Lightning, Planet, Black heart
        return ['🌙', '⭐', '🦉', '✨', '🌌', '⚡', '🪐', '🖤'];

      default: // Modern Light / Auto
        return ['☀️', '🌿', '🕊️', '🍏', '💮', '✨', '🌾', '🌸'];
    }
  }, [themeId]);

  // Generate a balanced, non-distracting staggered watermark grid (5 rows x 3 cols)
  const patternGrid = useMemo(() => {
    const rows = 5;
    const cols = 3;
    const items: { top: number; left: number; emoji: string; size: number }[] = [];

    const colWidth = SCREEN_WIDTH / cols;
    const rowHeight = SCREEN_HEIGHT / rows;

    let index = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const emoji = motifs[index % motifs.length] || '❄️';
        // Stagger positions slightly for organic, artistic wallpaper rhythm
        const offsetX = (r % 2 === 1 ? colWidth * 0.22 : colWidth * 0.12) + (c * colWidth);
        const offsetY = (r * rowHeight) + (rowHeight * 0.22);
        items.push({
          top: Math.round(offsetY),
          left: Math.round(offsetX),
          emoji,
          size: 28,
        });
        index++;
      }
    }
    return items;
  }, [motifs]);

  const patternOpacity = colors.isDark ? 0.22 : 0.16;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* 1. Underlying Themed Structural Geometric Art */}
      <ThemeGeometricArt
        styleKey={colors.designStyle || 'clean_minimal'}
        primary={colors.primary}
        isDark={colors.isDark}
      />

      {/* 2. Atmospheric Themed Watermark Motifs */}
      {patternGrid.map((item, idx) => (
        <View
          key={idx}
          style={[
            styles.itemWrap,
            {
              top: item.top,
              left: item.left,
              opacity: patternOpacity,
            },
          ]}
        >
          <Text style={[styles.emojiText, { fontSize: item.size }]}>
            {item.emoji}
          </Text>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  itemWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: {
    textAlign: 'center',
  },

  // Alpana Geometric Art
  alpanaDiamond: {
    position: 'absolute',
    borderWidth: 1.5,
    transform: [{ rotate: '45deg' }],
  },

  // Water Ripple Rings
  rippleRing: {
    position: 'absolute',
    borderWidth: 1.5,
  },

  // Solar Arcs
  solarArc: {
    position: 'absolute',
    borderWidth: 2,
  },

  // Cloud Silhouettes
  cloudPill: {
    position: 'absolute',
    borderWidth: 1,
  },

  // Winter Frost Crystalline Stars
  frostStarWrap: {
    position: 'absolute',
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frostSquare: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderWidth: 1.5,
  },

  // Spring Floral Petal Loops
  floralPetal: {
    position: 'absolute',
    width: 50,
    height: 80,
    borderRadius: 40,
    borderWidth: 1.5,
  },

  // Swiss Minimalist Grid Dots
  dotRow: {
    position: 'absolute',
    width: SCREEN_WIDTH,
    height: 4,
  },
  gridDot: {
    position: 'absolute',
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
  },

  // Midnight Star Constellations
  constellationDot: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  constellationLine: {
    position: 'absolute',
    height: 1,
  },

  // AMOLED Cyber Circuit
  circuitBracket: {
    position: 'absolute',
    width: 60,
    height: 60,
  },
  circuitNode: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
