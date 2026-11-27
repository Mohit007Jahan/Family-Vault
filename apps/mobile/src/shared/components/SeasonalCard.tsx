import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  StyleProp,
  ViewStyle,
  Animated,
} from 'react-native';
import { useApp } from '../../app/AppProvider';

interface SeasonalCardProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  hideBanner?: boolean;
  accentBadge?: React.ReactNode;
  showOrnamentalBorder?: boolean;
}

/**
 * AlponaOrnamentalLine:
 * Cultural decorative divider line featuring traditional Bengali Alpona motifs,
 * seasonal botanical glyphs, and subtle glowing flourishes.
 */
export const AlponaOrnamentalLine: React.FC<{ style?: StyleProp<ViewStyle>; compact?: boolean }> = ({
  style,
  compact = false,
}) => {
  const { colors } = useApp();
  const flower = colors.seasonalFlowerSymbol || '🌸';
  const fruit = colors.seasonalFruitSymbol || '🥭';
  const crop = colors.seasonalCropSymbol || '🌾';
  const symbol = colors.seasonalSymbol || '☀️';

  if (compact) {
    return (
      <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 4 }, style]}>
        <Text style={{ fontSize: 10, color: colors.primary + '60', letterSpacing: 2 }}>
          {`~ ✦ ~ ${flower} ~ ✦ ~`}
        </Text>
      </View>
    );
  }

  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 6, opacity: 0.85 }, style]}>
      <Text style={{ fontSize: 11, color: colors.primary + '75', letterSpacing: 3, fontWeight: '600' }}>
        {`~ ৹ ~ ${flower} ~ ৹ ~ ${symbol} ~ ৹ ~ ${fruit} ~ ৹ ~`}
      </Text>
    </View>
  );
};

/**
 * SeasonalCard:
 * Deeply themed card component that decorates containers across the app with:
 * 1. An animated swaying top seasonal ribbon (Fruit, Flower, Crop, Weather, Animal, Bird)
 * 2. Elegant botanical corner flourishes in all four corners
 * 3. Themed borders, bold primary top accent bar, and subtle seasonal glow
 * 4. 60fps continuous gentle sway loop for seasonal badges
 * 5. Traditional Alpona ornamental border trims
 */
export const SeasonalCard: React.FC<SeasonalCardProps> = ({
  children,
  title,
  subtitle,
  style,
  contentStyle,
  hideBanner = false,
  accentBadge,
  showOrnamentalBorder = true,
}) => {
  const { colors, motif, lang } = useApp();

  // Gentle rhythmic sway driver for seasonal card corner badges
  const sway = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: 2800, useNativeDriver: true }),
        Animated.timing(sway, { toValue: 0, duration: 2800, useNativeDriver: true }),
      ])
    );
    swayLoop.start();
    return () => swayLoop.stop();
  }, []);

  const badgeRotateLeft = sway.interpolate({
    inputRange: [0, 1],
    outputRange: ['-6deg', '6deg'],
  });

  const badgeRotateRight = sway.interpolate({
    inputRange: [0, 1],
    outputRange: ['6deg', '-6deg'],
  });

  const badgeScale = sway.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.04],
  });

  return (
    <View
      style={[
        styles.cardContainer,
        {
          backgroundColor: colors.surface,
          borderColor: colors.outlineVariant || (colors.primary + '35'),
          borderTopColor: colors.primary,
          borderTopWidth: colors.cardBorderWidth ? Math.max(3, colors.cardBorderWidth * 2) : 4,
          borderBottomColor: colors.primary + '35',
          borderBottomWidth: 2,
          borderWidth: colors.cardBorderWidth || 1,
          borderRadius: colors.cardRadius || 18,
          shadowColor: colors.cardShadowColor || colors.primary,
          elevation: colors.cardElevation ?? 3,
        },
        style,
      ]}
    >
      {/* Top Seasonal Decorative Ribbon Banner */}
      {!hideBanner ? (
        <View
          style={[
            styles.bannerRow,
            {
              backgroundColor: colors.badgeBg || colors.primaryContainer || (colors.primary + '18'),
              borderColor: colors.badgeBorder || (colors.primary + '35'),
            },
          ]}
        >
          {/* Left Swaying Seasonal Badge: Weather + Fruit + Flower */}
          <Animated.View
            style={[
              styles.badgePill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.primary + '40',
                transform: [{ rotate: badgeRotateLeft }, { scale: badgeScale }],
              },
            ]}
          >
            <Text style={styles.badgeText}>
              {colors.seasonalSymbol || '🌾'} {colors.seasonalFruitSymbol || '🍈'} {colors.seasonalFlowerSymbol || '🌼'}
            </Text>
          </Animated.View>

          {/* Center Bengali Season Identity */}
          <View style={styles.bannerCenterCol}>
            <Text style={[styles.bannerSeasonTitle, { color: colors.badgeText || colors.primary }]} numberOfLines={1}>
              {lang === 'bn' ? motif?.nameBn : `${motif?.nameBn} (${motif?.nameEn})`}
            </Text>
            <Text style={[styles.bannerSeasonSubtitle, { color: colors.onSurface }]} numberOfLines={1}>
              {motif?.tagline || motif?.bengaliMonths || ''}
            </Text>
          </View>

          {/* Right Swaying Seasonal Badge: Crop + Animal + Bird */}
          <Animated.View
            style={[
              styles.badgePill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.primary + '40',
                transform: [{ rotate: badgeRotateRight }, { scale: badgeScale }],
              },
            ]}
          >
            <Text style={styles.badgeText}>
              {colors.seasonalCropSymbol || '🌾'} {colors.seasonalAnimalSymbol || '🐇'} {colors.seasonalBirdSymbol || '🕊️'}
            </Text>
          </Animated.View>
        </View>
      ) : null}

      {/* Decorative Botanical Corner Flourishes (Top) */}
      <View style={styles.cornerFlourishWrap} pointerEvents="none">
        <Text style={[styles.cornerFlourishText, { color: colors.primary + '55' }]}>❀</Text>
        <Text style={[styles.cornerFlourishText, { color: colors.primary + '55' }]}>✿</Text>
      </View>

      {/* Decorative Botanical Corner Flourishes (Bottom) */}
      <View style={styles.cornerFlourishWrapBottom} pointerEvents="none">
        <Text style={[styles.cornerFlourishText, { color: colors.primary + '40' }]}>❖</Text>
        <Text style={[styles.cornerFlourishText, { color: colors.primary + '40' }]}>❖</Text>
      </View>

      {/* Optional Card Title & Subtitle Flanked by Seasonal Emblems */}
      {title ? (
        <View style={styles.titleWrap}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Text style={{ fontSize: 18 }}>{colors.seasonalSymbol || '🌾'}</Text>
              <Text style={[styles.cardTitle, { color: colors.onSurface }]}>{title}</Text>
              <Text style={{ fontSize: 16 }}>{colors.seasonalFlowerSymbol || '🌼'}</Text>
            </View>
            {accentBadge}
          </View>
          {subtitle ? (
            <Text style={[styles.cardSubtitle, { color: colors.outline }]}>{subtitle}</Text>
          ) : null}
          {showOrnamentalBorder ? <AlponaOrnamentalLine compact={true} /> : null}
        </View>
      ) : null}

      {/* Card Content */}
      <View style={[styles.contentWrap, contentStyle]}>
        {children}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    borderWidth: 1.5,
    marginVertical: 12,
    marginBottom: 32,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
    overflow: 'hidden',
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 13,
  },
  bannerCenterCol: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  bannerSeasonTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  bannerSeasonSubtitle: {
    fontSize: 10,
    fontWeight: '600',
    opacity: 0.85,
    marginTop: 1,
  },
  cornerFlourishWrap: {
    position: 'absolute',
    top: 48,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cornerFlourishWrapBottom: {
    position: 'absolute',
    bottom: 6,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cornerFlourishText: {
    fontSize: 16,
    fontWeight: '300',
  },
  titleWrap: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 4,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  contentWrap: {
    padding: 18,
    paddingTop: 10,
  },
});
