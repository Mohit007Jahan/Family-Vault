import React, { useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { ThemeId } from '@familyvault/shared-types';
import { SEASON_MOTIFS, THEME_PALETTES, ThemeColors, SeasonMotif } from '@familyvault/core';
import { useApp } from '../../app/AppProvider';
import { useResponsive } from '../theme/responsive';
import { FamilyVaultLogo } from './FamilyVaultLogo';

interface ThemeSelectorProps {
  onClose?: () => void;
  compact?: boolean;
}

type ThemeCategory = 'SEASONS' | 'CLASSIC' | 'AUTO';

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({ onClose, compact = false }) => {
  const { themeId, setTheme, lang, colors, motif: currentMotif } = useApp();
  const { width, cardWidth, moderateScale, fontSize, isTablet } = useResponsive();

  const [activeCategory, setActiveCategory] = useState<ThemeCategory>(() => {
    if (themeId === ThemeId.AUTO) return 'AUTO';
    if ([ThemeId.LIGHT, ThemeId.DARK, ThemeId.AMOLED].includes(themeId)) return 'CLASSIC';
    return 'SEASONS';
  });

  const seasonKeys: ThemeId[] = [
    ThemeId.GRISHSHO,
    ThemeId.BORSHA,
    ThemeId.SHOROT,
    ThemeId.HEMONTO,
    ThemeId.SHEET,
    ThemeId.BOSHONTO,
  ];

  const classicKeys: ThemeId[] = [
    ThemeId.LIGHT,
    ThemeId.DARK,
    ThemeId.AMOLED,
  ];

  const autoKeys: ThemeId[] = [
    ThemeId.AUTO,
  ];

  const currentList = useMemo(() => {
    switch (activeCategory) {
      case 'SEASONS':
        return seasonKeys;
      case 'CLASSIC':
        return classicKeys;
      case 'AUTO':
        return autoKeys;
      default:
        return seasonKeys;
    }
  }, [activeCategory]);

  // Responsive card dimension (adapts to screen size smoothly)
  const computedCardWidth = useMemo(() => {
    if (isTablet) {
      return cardWidth(2, 32, 16);
    }
    return Math.min(Math.round(width * 0.85), 360);
  }, [width, isTablet, cardWidth]);

  return (
    <View style={[styles.container, { backgroundColor: colors.surface }]}>
      {/* Header bar */}
      <View style={[styles.headerRow, { borderBottomColor: colors.outlineVariant || colors.surfaceVariant }]}>
        <View style={styles.headerLeft}>
          <FamilyVaultLogo size="sm" shape="circle" variant="adaptive" />
          <View style={styles.headerTitleCol}>
            <Text style={[styles.title, { color: colors.onSurface, fontSize: fontSize(16) }]}>
              {lang === 'bn' ? 'বাংলাদেশ ছয় ঋতু ও থিম' : 'Themes & Six Seasons'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.primary, fontSize: fontSize(12) }]}>
              {colors.seasonalSymbol}{' '}
              {lang === 'bn'
                ? `সক্রিয় থিম: ${currentMotif.nameBn}`
                : `Active: ${currentMotif.nameEn}`}
            </Text>
          </View>
        </View>

        {onClose ? (
          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: colors.surfaceVariant }]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close theme selector"
          >
            <Text style={[styles.closeBtnText, { color: colors.onSurface }]}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Category selector tabs */}
      <View style={[styles.categoryRow, { backgroundColor: colors.surfaceVariant }]}>
        <TouchableOpacity
          style={[
            styles.categoryBtn,
            activeCategory === 'SEASONS' && { backgroundColor: colors.primary },
          ]}
          onPress={() => setActiveCategory('SEASONS')}
        >
          <Text
            style={[
              styles.categoryBtnText,
              {
                color: activeCategory === 'SEASONS' ? colors.onPrimary : colors.onSurface,
                fontSize: fontSize(12),
              },
            ]}
          >
            {lang === 'bn' ? '🌸 ছয় ঋতু' : '🌸 Six Seasons'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.categoryBtn,
            activeCategory === 'CLASSIC' && { backgroundColor: colors.primary },
          ]}
          onPress={() => setActiveCategory('CLASSIC')}
        >
          <Text
            style={[
              styles.categoryBtnText,
              {
                color: activeCategory === 'CLASSIC' ? colors.onPrimary : colors.onSurface,
                fontSize: fontSize(12),
              },
            ]}
          >
            {lang === 'bn' ? '🎨 ক্লাসিক ও ওলেড' : '🎨 Classic & OLED'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.categoryBtn,
            activeCategory === 'AUTO' && { backgroundColor: colors.primary },
          ]}
          onPress={() => setActiveCategory('AUTO')}
        >
          <Text
            style={[
              styles.categoryBtnText,
              {
                color: activeCategory === 'AUTO' ? colors.onPrimary : colors.onSurface,
                fontSize: fontSize(12),
              },
            ]}
          >
            {lang === 'bn' ? '⚡ স্বয়ংক্রিয়' : '⚡ Auto (System)'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Seasonal & Theme Cards Scroll */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {currentList.map((id) => {
          const itemMotif: SeasonMotif = SEASON_MOTIFS[id] || SEASON_MOTIFS[ThemeId.SHOROT];
          const palette: ThemeColors = THEME_PALETTES[id] || THEME_PALETTES[ThemeId.SHOROT];
          const isSelected = id === themeId;

          return (
            <View
              key={id}
              style={[
                styles.motifCard,
                {
                  width: computedCardWidth,
                  backgroundColor: palette.background,
                  borderColor: isSelected ? palette.primary : (palette.outlineVariant || palette.outline),
                  borderWidth: isSelected ? 2.5 : 1,
                  borderRadius: palette.cardRadius || 16,
                },
              ]}
            >
              {/* Card Header with Theme Color Accent */}
              <View
                style={[
                  styles.cardHeader,
                  {
                    backgroundColor: palette.primary,
                    borderTopLeftRadius: (palette.cardRadius || 16) - 1,
                    borderTopRightRadius: (palette.cardRadius || 16) - 1,
                  },
                ]}
              >
                <View style={styles.cardHeaderLeft}>
                  <Text style={styles.cardEmojis}>{palette.seasonalSymbol} {itemMotif.emojis}</Text>
                  <Text style={[styles.cardSeasonTitle, { fontSize: fontSize(14.5) }]}>
                    {lang === 'bn' ? itemMotif.nameBn : itemMotif.nameEn}
                  </Text>
                </View>

                {isSelected ? (
                  <View style={styles.activePill}>
                    <Text style={styles.activePillText}>✓ {lang === 'bn' ? 'সক্রিয়' : 'Active'}</Text>
                  </View>
                ) : null}
              </View>

              {/* Card Body wrapped in vertical scroll for full accessibility */}
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.cardBody}
              >
                {/* Palette color preview swatches */}
                <View style={styles.swatchRow}>
                  <View style={[styles.swatchDot, { backgroundColor: palette.primary }]} />
                  <View style={[styles.swatchDot, { backgroundColor: palette.secondary }]} />
                  <View style={[styles.swatchDot, { backgroundColor: palette.surface }]} />
                  <View style={[styles.swatchDot, { backgroundColor: palette.surfaceVariant }]} />
                  <Text style={[styles.paletteInfoText, { color: palette.onBackground, fontSize: fontSize(10.5) }]}>
                    {palette.isDark
                      ? (id === ThemeId.AMOLED ? (lang === 'bn' ? '০% ওলেড ব্ল্যাক' : '0% OLED Black') : (lang === 'bn' ? 'ডার্ক মোড' : 'Dark Mode'))
                      : (lang === 'bn' ? 'লাইট মোড' : 'Light Mode')}
                  </Text>
                </View>

                {/* Visual Design System Badge */}
                <View style={[styles.designBadgeWrap, { backgroundColor: palette.primaryContainer, borderColor: palette.primary + '40', borderRadius: (palette.cardRadius || 12) * 0.7 }]}>
                  <Text style={[styles.designBadgeTitle, { color: palette.onPrimaryContainer, fontSize: fontSize(11) }]}>
                    🎨 {lang === 'bn' ? (palette.designNameBn || itemMotif.nameBn) : (palette.designName || itemMotif.nameEn)}
                  </Text>
                  <Text style={[styles.designBadgeSub, { color: palette.primary, fontSize: fontSize(9.5) }]}>
                    ✨ {lang === 'bn' ? (palette.designBadgeBn || 'ডিজাইন থিম') : (palette.designBadge || 'Design Theme')} • {palette.cardRadius}px {lang === 'bn' ? 'বক্রতা' : 'Radius'} • {palette.cardBorderWidth}px {lang === 'bn' ? 'বর্ডার' : 'Border'}
                  </Text>
                </View>

                {/* Bengali months & poetic tagline */}
                <Text style={[styles.monthText, { color: palette.primary, fontSize: fontSize(12) }]}>
                  📅 {itemMotif.bengaliMonths}
                </Text>
                <Text style={[styles.taglineText, { color: palette.onBackground, fontSize: fontSize(11.5) }]} numberOfLines={2}>
                  "{lang === 'bn' ? itemMotif.tagline : (palette.seasonalTaglineEn || itemMotif.tagline)}"
                </Text>

                {/* Live Preview: Themed Chat Bubble */}
                <View
                  style={[
                    styles.previewContainer,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.outlineVariant || palette.outline,
                      borderRadius: palette.cardRadius || 12,
                    },
                  ]}
                >
                  <Text style={[styles.previewLabel, { color: palette.primary, fontSize: fontSize(10) }]}>
                    {lang === 'bn' ? 'থিম প্রিভিউ:' : 'Live Theme Preview:'}
                  </Text>
                  <View
                    style={[
                      styles.previewBubble,
                      {
                        backgroundColor: palette.primaryContainer,
                        borderColor: palette.primary + '50',
                        borderWidth: palette.cardBorderWidth || 1,
                        borderRadius: palette.bubbleRadius || 14,
                        borderTopLeftRadius: palette.bubbleShape === 'droplet' ? 22 : (palette.bubbleShape === 'petal' ? 24 : palette.bubbleRadius),
                        borderTopRightRadius: palette.bubbleShape === 'petal' ? 6 : palette.bubbleRadius,
                        borderBottomLeftRadius: palette.bubbleShape === 'droplet' ? 4 : palette.bubbleRadius,
                        borderBottomRightRadius: palette.bubbleShape === 'sharp' ? 4 : palette.bubbleRadius,
                      },
                    ]}
                  >
                    <Text style={[styles.previewBubbleText, { color: palette.onPrimaryContainer, fontSize: fontSize(11) }]}>
                      {palette.seasonalSymbol} {lang === 'bn' ? itemMotif.tagline : itemMotif.nameEn}
                    </Text>
                  </View>
                </View>

                {/* Seasonal Elements Grid: Fruit, Flower, Crop, Weather, Bird, Animal */}
                <View style={styles.motifGrid}>
                  <View style={[styles.motifRow, { backgroundColor: palette.surface, borderRadius: (palette.cardRadius || 12) * 0.7 }]}>
                    <Text style={styles.motifRowIcon}>{palette.seasonalFruitSymbol}</Text>
                    <View style={styles.motifRowContent}>
                      <Text style={[styles.motifRowLabel, { color: palette.primary, fontSize: fontSize(9.5) }]}>
                        {lang === 'bn' ? 'ফল' : 'Fruit'}
                      </Text>
                      <Text style={[styles.motifRowValue, { color: palette.onSurface, fontSize: fontSize(11) }]} numberOfLines={1}>
                        {itemMotif.fruit}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.motifRow, { backgroundColor: palette.surface, borderRadius: (palette.cardRadius || 12) * 0.7 }]}>
                    <Text style={styles.motifRowIcon}>{palette.seasonalFlowerSymbol}</Text>
                    <View style={styles.motifRowContent}>
                      <Text style={[styles.motifRowLabel, { color: palette.primary, fontSize: fontSize(9.5) }]}>
                        {lang === 'bn' ? 'ফুল' : 'Flower'}
                      </Text>
                      <Text style={[styles.motifRowValue, { color: palette.onSurface, fontSize: fontSize(11) }]} numberOfLines={1}>
                        {itemMotif.flower}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.motifRow, { backgroundColor: palette.surface, borderRadius: (palette.cardRadius || 12) * 0.7 }]}>
                    <Text style={styles.motifRowIcon}>{palette.seasonalCropSymbol}</Text>
                    <View style={styles.motifRowContent}>
                      <Text style={[styles.motifRowLabel, { color: palette.primary, fontSize: fontSize(9.5) }]}>
                        {lang === 'bn' ? 'ফসল ও প্রকৃতি' : 'Crops & Nature'}
                      </Text>
                      <Text style={[styles.motifRowValue, { color: palette.onSurface, fontSize: fontSize(11) }]} numberOfLines={1}>
                        {itemMotif.crops}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.motifRow, { backgroundColor: palette.surface, borderRadius: (palette.cardRadius || 12) * 0.7 }]}>
                    <Text style={styles.motifRowIcon}>{palette.seasonalWeatherSymbol}</Text>
                    <View style={styles.motifRowContent}>
                      <Text style={[styles.motifRowLabel, { color: palette.primary, fontSize: fontSize(9.5) }]}>
                        {lang === 'bn' ? 'আবহাওয়া ও অ্যানিমেশন' : 'Weather & Animation'}
                      </Text>
                      <Text style={[styles.motifRowValue, { color: palette.onSurface, fontSize: fontSize(11) }]} numberOfLines={1}>
                        {itemMotif.weather} ({palette.animationType})
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.motifRow, { backgroundColor: palette.surface, borderRadius: (palette.cardRadius || 12) * 0.7 }]}>
                    <Text style={styles.motifRowIcon}>{palette.seasonalBirdSymbol}</Text>
                    <View style={styles.motifRowContent}>
                      <Text style={[styles.motifRowLabel, { color: palette.primary, fontSize: fontSize(9.5) }]}>
                        {lang === 'bn' ? 'পাখি' : 'Birds'}
                      </Text>
                      <Text style={[styles.motifRowValue, { color: palette.onSurface, fontSize: fontSize(11) }]} numberOfLines={1}>
                        {itemMotif.birds}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.motifRow, { backgroundColor: palette.surface, borderRadius: (palette.cardRadius || 12) * 0.7 }]}>
                    <Text style={styles.motifRowIcon}>{palette.seasonalAnimalSymbol}</Text>
                    <View style={styles.motifRowContent}>
                      <Text style={[styles.motifRowLabel, { color: palette.primary, fontSize: fontSize(9.5) }]}>
                        {lang === 'bn' ? 'প্রাণী' : 'Fauna'}
                      </Text>
                      <Text style={[styles.motifRowValue, { color: palette.onSurface, fontSize: fontSize(11) }]} numberOfLines={1}>
                        {itemMotif.animal}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Apply Theme Button */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={[
                    styles.applyBtn,
                    {
                      backgroundColor: isSelected ? palette.primary : palette.surfaceVariant,
                      borderRadius: palette.buttonRadius || 12,
                    },
                  ]}
                  onPress={() => {
                    setTheme(id);
                    if (onClose) onClose();
                  }}
                >
                  <Text
                    style={[
                      styles.applyBtnText,
                      {
                        color: isSelected ? palette.onPrimary : palette.primary,
                        fontSize: fontSize(12.5),
                      },
                    ]}
                  >
                    {isSelected
                      ? (lang === 'bn' ? '✓ ব্যবহৃত হচ্ছে' : '✓ Active Theme')
                      : (lang === 'bn' ? 'এই থিম প্রয়োগ করুন' : 'Apply Theme')}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingVertical: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  headerTitleCol: {
    flex: 1,
  },
  title: {
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  subtitle: {
    fontWeight: '600',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  categoryRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 4,
    marginVertical: 10,
  },
  categoryBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryBtnText: {
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 14,
    paddingBottom: 16,
  },
  motifCard: {
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 5,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  cardEmojis: {
    fontSize: 15,
  },
  cardSeasonTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  activePill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  activePillText: {
    color: '#0F172A',
    fontSize: 11,
    fontWeight: '800',
  },
  cardBody: {
    padding: 12,
    gap: 7,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatchDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#00000015',
  },
  paletteInfoText: {
    marginLeft: 4,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  designBadgeWrap: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
    gap: 2,
    marginTop: 2,
  },
  designBadgeTitle: {
    fontWeight: '700',
  },
  designBadgeSub: {
    fontWeight: '600',
  },
  monthText: {
    fontWeight: '700',
  },
  taglineText: {
    fontWeight: '600',
    lineHeight: 16,
    fontStyle: 'italic',
  },
  previewContainer: {
    padding: 8,
    borderWidth: 1,
    gap: 4,
  },
  previewLabel: {
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  previewBubble: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  previewBubbleText: {
    fontWeight: '600',
  },
  motifGrid: {
    gap: 5,
  },
  motifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 8,
  },
  motifRowIcon: {
    fontSize: 14,
  },
  motifRowContent: {
    flex: 1,
  },
  motifRowLabel: {
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  motifRowValue: {
    fontWeight: '600',
  },
  applyBtn: {
    marginTop: 4,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    fontWeight: '800',
  },
});
