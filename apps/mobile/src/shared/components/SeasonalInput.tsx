import React, { useState } from 'react';
import {
  View,
  TextInput,
  Text,
  StyleSheet,
  StyleProp,
  ViewStyle,
  KeyboardTypeOptions,
} from 'react-native';
import { useApp } from '../../app/AppProvider';

interface SeasonalInputProps {
  icon?: string;
  placeholder?: string;
  value: string;
  onChangeText: (text: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  style?: StyleProp<ViewStyle>;
}

/**
 * SeasonalInput:
 * Decorated text input field infused with seasonal styling:
 * - Leading seasonal badge emblem
 * - Themed border and focus ring with seasonal primary color
 * - Subtle seasonal background tint
 */
export const SeasonalInput: React.FC<SeasonalInputProps> = ({
  icon,
  placeholder,
  value,
  onChangeText,
  secureTextEntry = false,
  keyboardType = 'default',
  maxLength,
  autoCapitalize = 'sentences',
  style,
}) => {
  const { colors } = useApp();
  const [isFocused, setIsFocused] = useState(false);

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceSubtle || (colors.surfaceVariant + '25'),
          borderColor: isFocused
            ? colors.primary
            : colors.outlineVariant || (colors.primary + '30'),
          borderRadius: colors.buttonRadius || 12,
          shadowColor: isFocused ? colors.primary : 'transparent',
          shadowOpacity: isFocused ? 0.12 : 0,
        },
        style,
      ]}
    >
      {/* Leading Seasonal Badge Icon */}
      {icon ? (
        <View
          style={[
            styles.iconBadge,
            {
              backgroundColor: colors.badgeBg || colors.primaryContainer || (colors.primary + '20'),
              borderColor: colors.badgeBorder || (colors.primary + '35'),
            },
          ]}
        >
          <Text style={styles.iconText}>{icon}</Text>
        </View>
      ) : null}

      <TextInput
        style={[
          styles.textInput,
          {
            color: colors.onSurface,
          },
        ]}
        placeholder={placeholder}
        placeholderTextColor={colors.outline}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        maxLength={maxLength}
        autoCapitalize={autoCapitalize}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 12,
    minHeight: 50,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
    elevation: 1,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  iconText: {
    fontSize: 16,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
});
