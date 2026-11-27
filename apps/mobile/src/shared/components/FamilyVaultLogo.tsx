import React, { useMemo } from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle, Image } from 'react-native';
import { useApp } from '../../app/AppProvider';
import { useResponsive } from '../theme/responsive';
import { FAMILY_VAULT_LOGO_URI } from '../../assets/logoBase64';

const LOCAL_LOGO = require('../../assets/logo.png');

export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
export type LogoVariant = 'adaptive' | 'filled' | 'outlined' | 'glow' | 'plain';
export type LogoShape = 'circle' | 'squircle' | 'none';

export interface FamilyVaultLogoProps {
  size?: LogoSize;
  variant?: LogoVariant;
  shape?: LogoShape;
  showText?: boolean;
  layout?: 'row' | 'column';
  tagline?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * FamilyVaultLogo Component
 * Ultra-high-performance, theme-adaptive official branding emblem.
 * Dynamically reacts to Bangladesh Six Seasons, Classic, and AMOLED themes.
 * Guaranteed 100% visible on every screen with smooth anti-aliased transparency.
 */
export const FamilyVaultLogo: React.FC<FamilyVaultLogoProps> = ({
  size = 'md',
  variant = 'adaptive',
  shape = 'circle',
  showText = false,
  layout = 'row',
  tagline,
  style,
}) => {
  const { colors } = useApp();
  const { moderateScale, fontSize } = useResponsive();

  const dimension = useMemo(() => {
    if (typeof size === 'number') return size;
    switch (size) {
      case 'xs':
        return moderateScale(28);
      case 'sm':
        return moderateScale(38);
      case 'md':
        return moderateScale(48);
      case 'lg':
        return moderateScale(88);
      case 'xl':
        return moderateScale(116);
      default:
        return moderateScale(48);
    }
  }, [size, moderateScale]);

  // Theme-adaptive circular badge container: displays the authentic glowing shield
  // with a vibrant seasonal ring border (colors.primary) matching the active theme
  const containerStyle = useMemo(() => {
    if (shape === 'none') {
      return null;
    }
    const borderRadius = shape === 'circle' ? dimension / 2 : Math.round(dimension * 0.25);

    return {
      width: dimension,
      height: dimension,
      borderRadius,
      backgroundColor: '#010D20',
      borderWidth: 2,
      borderColor: colors.primary,
      justifyContent: 'center' as const,
      alignItems: 'center' as const,
      overflow: 'hidden' as const,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.35,
      shadowRadius: 3,
      elevation: 3,
    };
  }, [shape, dimension, colors.primary]);

  const imageSource = LOCAL_LOGO || { uri: FAMILY_VAULT_LOGO_URI };

  return (
    <View style={[layout === 'row' ? styles.rowContainer : styles.columnContainer, style]}>
      {containerStyle ? (
        <View style={containerStyle}>
          <Image
            source={imageSource}
            style={{
              width: dimension,
              height: dimension,
            }}
            resizeMode="cover"
          />
        </View>
      ) : (
        <Image
          source={imageSource}
          style={{
            width: dimension,
            height: dimension,
            borderRadius: Math.round(dimension * 0.18),
          }}
          resizeMode="contain"
        />
      )}

      {/* Optional Brand Typography */}
      {showText && (
        <View style={layout === 'row' ? styles.textColRow : styles.textColCenter}>
          <Text
            style={[
              styles.brandText,
              {
                color: colors.primary,
                fontSize: fontSize(dimension > 60 ? 24 : 18),
                letterSpacing: 0.3,
              },
            ]}
          >
            Family<Text style={{ color: colors.onSurface }}>Vault</Text>
          </Text>
          {tagline ? (
            <Text
              style={[
                styles.tagline,
                {
                  color: colors.outline,
                  fontSize: fontSize(11),
                },
              ]}
              numberOfLines={1}
            >
              {tagline}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  rowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  columnContainer: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  textColRow: {
    justifyContent: 'center',
  },
  textColCenter: {
    alignItems: 'center',
    marginTop: 4,
  },
  brandText: {
    fontWeight: '800',
  },
  tagline: {
    fontWeight: '600',
    marginTop: 2,
  },
});
