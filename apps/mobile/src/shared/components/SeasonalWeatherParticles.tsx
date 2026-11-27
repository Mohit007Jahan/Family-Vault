import React, { useEffect, useRef, useState } from 'react';
import { View, Animated, StyleSheet, Dimensions, Text, AppState, NativeModules } from 'react-native';
import { useApp } from '../../app/AppProvider';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

/**
 * SeasonalWeatherParticles:
 * 60fps hardware-accelerated animated weather & seasonal atmosphere for all 6 Bengali
 * seasons (ষড়ঋতু) and modern themes.
 *
 * Implements rich, visible, smooth animations:
 * - Shorot (Autumn): Drifting soft clouds across the sky, swaying Kashful reeds, falling Shiuli florets & crane feathers
 * - Sheet (Winter): Dancing crystalline snowflakes, marigold blossoms, winter oranges & migratory wild ducks
 * - Boshonto (Spring): Swirling scarlet Palash/Shimul petals, fresh green leaves & fluttering colorful butterfly
 * - Borsha (Monsoon): Streaming translucent raindrops, floating Kadamba blossoms & river Hilsa / water lily ripples
 * - Hemonto (Late Autumn): Swaying ripe golden paddy sheaves, amber autumn leaves, mustard flowers & singing Doel bird
 * - Grishsho (Summer): Radiant sun with pulsating golden halo, shimmering sparkles & floating sweet mango blossoms
 * - Starry Night (Dark & AMOLED): Twinkling celestial stars breathing in rhythm, glowing crescent moon & nebula aura
 *
 * Positioned in foreground with pointerEvents="none" so particles float gracefully
 * over all cards, inputs, and screens without intercepting any touches!
 */
export const SeasonalWeatherParticles: React.FC = () => {
  const { colors } = useApp();
  const animType = colors.animationType || 'SUN_SHIMMER';

  const [isActive, setIsActive] = useState(() => AppState.currentState === 'active');
  const [isPowerSaver] = useState(() => {
    try {
      return NativeModules.NativeStorageModule?.getItem('fv_power_saver') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setIsActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  // Continuous rhythmic sway driver for organic fluttering, rotation & breathing
  const sway = useRef(new Animated.Value(0)).current;

  // Cloud / Sky glide drivers
  const glide1 = useRef(new Animated.Value(0)).current;
  const glide2 = useRef(new Animated.Value(0)).current;

  // 8 staggered falling / floating particle drivers
  const p1 = useRef(new Animated.Value(0)).current;
  const p2 = useRef(new Animated.Value(0)).current;
  const p3 = useRef(new Animated.Value(0)).current;
  const p4 = useRef(new Animated.Value(0)).current;
  const p5 = useRef(new Animated.Value(0)).current;
  const p6 = useRef(new Animated.Value(0)).current;
  const p7 = useRef(new Animated.Value(0)).current;
  const p8 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isActive || isPowerSaver) return;

    // Smooth continuous sway loop (3000ms forward, 3000ms back)
    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: 3000, useNativeDriver: true }),
        Animated.timing(sway, { toValue: 0, duration: 3000, useNativeDriver: true }),
      ])
    );
    swayLoop.start();

    // Slow, majestic sky glide loops
    const g1Loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glide1, { toValue: 1, duration: 22000, useNativeDriver: true }),
        Animated.timing(glide1, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    const g2Loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glide2, { toValue: 1, duration: 28000, useNativeDriver: true }),
        Animated.timing(glide2, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    g1Loop.start();
    g2Loop.start();

    // Particle fall loops with staggered durations and delays
    const createFall = (val: Animated.Value, duration: number, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: 1, duration, useNativeDriver: true }),
          Animated.timing(val, { toValue: 0, duration: 0, useNativeDriver: true }),
        ])
      );

    const f1 = createFall(p1, 6200, 0);
    const f2 = createFall(p2, 7500, 800);
    const f3 = createFall(p3, 6800, 1600);
    const f4 = createFall(p4, 8200, 2400);
    const f5 = createFall(p5, 5900, 3200);
    const f6 = createFall(p6, 7100, 4000);
    const f7 = createFall(p7, 6500, 4800);
    const f8 = createFall(p8, 7900, 5600);

    f1.start();
    f2.start();
    f3.start();
    f4.start();
    f5.start();
    f6.start();
    f7.start();
    f8.start();

    return () => {
      swayLoop.stop();
      g1Loop.stop();
      g2Loop.stop();
      f1.stop();
      f2.stop();
      f3.stop();
      f4.stop();
      f5.stop();
      f6.stop();
      f7.stop();
      f8.stop();
    };
  }, [animType, isActive, isPowerSaver]);

  if (!isActive || isPowerSaver) {
    return null;
  }

  // Organic horizontal sway interpolation (-20px to +20px)
  const swayX = sway.interpolate({
    inputRange: [0, 1],
    outputRange: [-18, 18],
  });

  // Fluttering rotation interpolation (-25deg to +25deg)
  const swayRotate = sway.interpolate({
    inputRange: [0, 1],
    outputRange: ['-24deg', '24deg'],
  });

  // Subtle breathing scale (0.94 to 1.06)
  const swayScale = sway.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, 1.06],
  });

  // =========================================================================
  // 1. AUTUMN (Shorot) - Drifting White Clouds, Kashful Reeds & Shiuli Florets
  // =========================================================================
  if (animType === 'CLOUD_DRIFT') {
    // Cloud 1 glides across upper screen
    const cloud1X = glide1.interpolate({
      inputRange: [0, 1],
      outputRange: [-120, SCREEN_WIDTH + 80],
    });
    // Cloud 2 glides in staggered path
    const cloud2X = glide2.interpolate({
      inputRange: [0, 1],
      outputRange: [SCREEN_WIDTH + 80, -120],
    });

    const shorotParticles = [
      { val: p1, left: SCREEN_WIDTH * 0.10, emoji: '🌼', size: 24 }, // Shiuli floret
      { val: p2, left: SCREEN_WIDTH * 0.28, emoji: '🌾', size: 26 }, // Kashful plume
      { val: p3, left: SCREEN_WIDTH * 0.48, emoji: '🌼', size: 22 }, // Shiuli floret
      { val: p4, left: SCREEN_WIDTH * 0.68, emoji: '🍈', size: 24 }, // Autumn grapefruit blossom
      { val: p5, left: SCREEN_WIDTH * 0.85, emoji: '🕊️', size: 22 }, // White crane feather
      { val: p6, left: SCREEN_WIDTH * 0.38, emoji: '🌼', size: 20 }, // Shiuli floret
      { val: p7, left: SCREEN_WIDTH * 0.58, emoji: '🌾', size: 24 }, // Kashful plume
      { val: p8, left: SCREEN_WIDTH * 0.92, emoji: '🌼', size: 22 }, // Shiuli floret
    ];

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Soft majestic drifting clouds */}
        <Animated.View
          style={[
            styles.cloud,
            {
              top: 35,
              transform: [{ translateX: cloud1X }],
              opacity: 0.70,
            },
          ]}
        >
          <Text style={{ fontSize: 38 }}>☁️</Text>
        </Animated.View>

        <Animated.View
          style={[
            styles.cloud,
            {
              top: 110,
              transform: [{ translateX: cloud2X }],
              opacity: 0.55,
            },
          ]}
        >
          <Text style={{ fontSize: 30 }}>☁️</Text>
        </Animated.View>

        {/* Swaying Kashful Reed in Bottom Left Corner */}
        <Animated.View
          style={[
            styles.cornerFlourish,
            {
              bottom: 15,
              left: 10,
              opacity: 0.85,
              transform: [{ rotate: swayRotate }, { scale: swayScale }],
            },
          ]}
        >
          <Text style={{ fontSize: 34 }}>🌾</Text>
        </Animated.View>

        {/* Swaying Kashful Reed in Bottom Right Corner */}
        <Animated.View
          style={[
            styles.cornerFlourish,
            {
              bottom: 15,
              right: 10,
              opacity: 0.85,
              transform: [{ rotate: swayRotate }, { scale: swayScale }],
            },
          ]}
        >
          <Text style={{ fontSize: 34 }}>🌾</Text>
        </Animated.View>

        {/* Falling Shiuli Florets & Kashful Plumes drifting down */}
        {shorotParticles.map((item, idx) => {
          const translateY = item.val.interpolate({
            inputRange: [0, 1],
            outputRange: [-30, SCREEN_HEIGHT + 30],
          });
          const opacity = item.val.interpolate({
            inputRange: [0, 0.15, 0.85, 1],
            outputRange: [0, 0.85, 0.85, 0],
          });

          return (
            <Animated.View
              key={idx}
              style={[
                styles.particle,
                {
                  left: item.left,
                  opacity,
                  transform: [{ translateY }, { translateX: swayX }, { rotate: swayRotate }],
                },
              ]}
            >
              <Text style={{ fontSize: item.size }}>{item.emoji}</Text>
            </Animated.View>
          );
        })}
      </View>
    );
  }

  // =========================================================================
  // 2. WINTER (Sheet) - Dancing Snowflakes, Marigold Blooms & Wild Ducks
  // =========================================================================
  if (animType === 'WINTER_MIST') {
    const duckX = glide1.interpolate({
      inputRange: [0, 1],
      outputRange: [-60, SCREEN_WIDTH + 60],
    });

    const winterParticles = [
      { val: p1, left: SCREEN_WIDTH * 0.08, emoji: '❄️', size: 24 },
      { val: p2, left: SCREEN_WIDTH * 0.22, emoji: '✨', size: 20 },
      { val: p3, left: SCREEN_WIDTH * 0.38, emoji: '🌻', size: 22 }, // Marigold petal
      { val: p4, left: SCREEN_WIDTH * 0.52, emoji: '❄️', size: 26 },
      { val: p5, left: SCREEN_WIDTH * 0.68, emoji: '🍊', size: 20 }, // Winter orange blossom
      { val: p6, left: SCREEN_WIDTH * 0.82, emoji: '❄️', size: 22 },
      { val: p7, left: SCREEN_WIDTH * 0.94, emoji: '✨', size: 18 },
      { val: p8, left: SCREEN_WIDTH * 0.45, emoji: '❄️', size: 24 },
    ];

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Migratory wild duck gliding across upper sky */}
        <Animated.View
          style={[
            styles.cloud,
            {
              top: 55,
              transform: [{ translateX: duckX }],
              opacity: 0.85,
            },
          ]}
        >
          <Text style={{ fontSize: 26 }}>🦆</Text>
        </Animated.View>

        {/* Dancing Snowflakes & Marigold Petals */}
        {winterParticles.map((item, idx) => {
          const translateY = item.val.interpolate({
            inputRange: [0, 1],
            outputRange: [-30, SCREEN_HEIGHT + 30],
          });
          const opacity = item.val.interpolate({
            inputRange: [0, 0.12, 0.88, 1],
            outputRange: [0, 0.85, 0.85, 0],
          });

          return (
            <Animated.View
              key={idx}
              style={[
                styles.particle,
                {
                  left: item.left,
                  opacity,
                  transform: [{ translateY }, { translateX: swayX }, { rotate: swayRotate }],
                },
              ]}
            >
              <Text style={{ fontSize: item.size }}>{item.emoji}</Text>
            </Animated.View>
          );
        })}
      </View>
    );
  }

  // =========================================================================
  // 3. SPRING (Boshonto) - Scarlet Palash Petals & Fluttering Butterfly
  // =========================================================================
  if (animType === 'SPRING_PETALS') {
    const butterflyX = sway.interpolate({
      inputRange: [0, 1],
      outputRange: [SCREEN_WIDTH * 0.45, SCREEN_WIDTH * 0.88],
    });
    const butterflyY = sway.interpolate({
      inputRange: [0, 1],
      outputRange: [70, 125],
    });

    const springParticles = [
      { val: p1, left: SCREEN_WIDTH * 0.10, emoji: '🌸', size: 24 }, // Palash petal
      { val: p2, left: SCREEN_WIDTH * 0.25, emoji: '🌺', size: 26 }, // Shimul bloom
      { val: p3, left: SCREEN_WIDTH * 0.42, emoji: '🍃', size: 22 }, // Fresh spring leaf
      { val: p4, left: SCREEN_WIDTH * 0.60, emoji: '🌸', size: 24 },
      { val: p5, left: SCREEN_WIDTH * 0.75, emoji: '🌺', size: 24 },
      { val: p6, left: SCREEN_WIDTH * 0.90, emoji: '🍃', size: 22 },
      { val: p7, left: SCREEN_WIDTH * 0.35, emoji: '🌸', size: 22 },
      { val: p8, left: SCREEN_WIDTH * 0.65, emoji: '🌺', size: 24 },
    ];

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Graceful fluttering butterfly */}
        <Animated.View
          style={[
            styles.butterflyWrap,
            {
              transform: [
                { translateX: butterflyX },
                { translateY: butterflyY },
                { rotate: swayRotate },
                { scale: swayScale },
              ],
            },
          ]}
        >
          <Text style={{ fontSize: 32, opacity: 0.90 }}>🦋</Text>
        </Animated.View>

        {/* Swirling Scarlet Petals & Leaves */}
        {springParticles.map((item, idx) => {
          const translateY = item.val.interpolate({
            inputRange: [0, 1],
            outputRange: [-30, SCREEN_HEIGHT + 30],
          });
          const opacity = item.val.interpolate({
            inputRange: [0, 0.12, 0.88, 1],
            outputRange: [0, 0.88, 0.88, 0],
          });

          return (
            <Animated.View
              key={idx}
              style={[
                styles.particle,
                {
                  left: item.left,
                  opacity,
                  transform: [{ translateY }, { translateX: swayX }, { rotate: swayRotate }],
                },
              ]}
            >
              <Text style={{ fontSize: item.size }}>{item.emoji}</Text>
            </Animated.View>
          );
        })}
      </View>
    );
  }

  // =========================================================================
  // 4. MONSOON (Borsha) - Translucent Raindrops, Kadamba Blooms & Water Lilies
  // =========================================================================
  if (animType === 'RAIN_FALL') {
    const rainParticles = [
      { val: p1, left: SCREEN_WIDTH * 0.08, len: 48, emoji: '🌸' }, // Kadamba blossom
      { val: p2, left: SCREEN_WIDTH * 0.22, len: 54, emoji: '🪷' }, // Water lily
      { val: p3, left: SCREEN_WIDTH * 0.38, len: 44, emoji: '🌧️' },
      { val: p4, left: SCREEN_WIDTH * 0.52, len: 52, emoji: '🌸' },
      { val: p5, left: SCREEN_WIDTH * 0.68, len: 46, emoji: '🪷' },
      { val: p6, left: SCREEN_WIDTH * 0.82, len: 50, emoji: '🌧️' },
      { val: p7, left: SCREEN_WIDTH * 0.92, len: 42, emoji: '🌸' },
      { val: p8, left: SCREEN_WIDTH * 0.45, len: 48, emoji: '🐟' }, // River Hilsa
    ];

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Peacock corner flourish */}
        <Animated.View
          style={[
            styles.cornerFlourish,
            {
              top: 50,
              right: 12,
              opacity: 0.85,
              transform: [{ rotate: swayRotate }, { scale: swayScale }],
            },
          ]}
        >
          <Text style={{ fontSize: 32 }}>🦚</Text>
        </Animated.View>

        {/* Streaming Raindrops & Floating Kadamba Flowers */}
        {rainParticles.map((item, idx) => {
          const translateY = item.val.interpolate({
            inputRange: [0, 1],
            outputRange: [-40, SCREEN_HEIGHT + 40],
          });
          const opacity = item.val.interpolate({
            inputRange: [0, 0.1, 0.85, 1],
            outputRange: [0, 0.80, 0.80, 0],
          });

          return (
            <React.Fragment key={idx}>
              {/* Slanted translucent raindrop streak */}
              <Animated.View
                style={[
                  styles.raindrop,
                  {
                    left: item.left,
                    height: item.len,
                    backgroundColor: colors.primary,
                    opacity,
                    transform: [{ translateY }, { rotate: '12deg' }],
                  },
                ]}
              />
              {/* Floating blossom or ripple */}
              <Animated.View
                style={[
                  styles.particle,
                  {
                    left: item.left + 8,
                    opacity,
                    transform: [{ translateY }, { translateX: swayX }],
                  },
                ]}
              >
                <Text style={{ fontSize: 18 }}>{item.emoji}</Text>
              </Animated.View>
            </React.Fragment>
          );
        })}
      </View>
    );
  }

  // =========================================================================
  // 5. LATE AUTUMN (Hemonto) - Golden Harvest Paddy, Mustard Blooms & Doel
  // =========================================================================
  if (animType === 'GOLDEN_HARVEST') {
    const harvestParticles = [
      { val: p1, left: SCREEN_WIDTH * 0.10, emoji: '🌾', size: 26 }, // Golden paddy
      { val: p2, left: SCREEN_WIDTH * 0.26, emoji: '🍂', size: 24 }, // Autumn leaf
      { val: p3, left: SCREEN_WIDTH * 0.44, emoji: '🌻', size: 22 }, // Mustard bloom
      { val: p4, left: SCREEN_WIDTH * 0.60, emoji: '🌾', size: 26 },
      { val: p5, left: SCREEN_WIDTH * 0.76, emoji: '🍁', size: 22 },
      { val: p6, left: SCREEN_WIDTH * 0.88, emoji: '🍯', size: 20 }, // Date palm honey pot
      { val: p7, left: SCREEN_WIDTH * 0.35, emoji: '🌾', size: 24 },
      { val: p8, left: SCREEN_WIDTH * 0.65, emoji: '🍂', size: 24 },
    ];

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* National bird Doel perched peacefully at top corner */}
        <Animated.View
          style={[
            styles.cornerFlourish,
            {
              top: 50,
              right: 15,
              opacity: 0.90,
              transform: [{ rotate: swayRotate }, { scale: swayScale }],
            },
          ]}
        >
          <Text style={{ fontSize: 32 }}>🐦</Text>
        </Animated.View>

        {/* Falling Golden Sheaves & Autumn Leaves */}
        {harvestParticles.map((item, idx) => {
          const translateY = item.val.interpolate({
            inputRange: [0, 1],
            outputRange: [-30, SCREEN_HEIGHT + 30],
          });
          const opacity = item.val.interpolate({
            inputRange: [0, 0.12, 0.88, 1],
            outputRange: [0, 0.85, 0.85, 0],
          });

          return (
            <Animated.View
              key={idx}
              style={[
                styles.particle,
                {
                  left: item.left,
                  opacity,
                  transform: [{ translateY }, { translateX: swayX }, { rotate: swayRotate }],
                },
              ]}
            >
              <Text style={{ fontSize: item.size }}>{item.emoji}</Text>
            </Animated.View>
          );
        })}
      </View>
    );
  }

  // =========================================================================
  // 6. NIGHT / AMOLED - Celestial Twinkling Stars & Glowing Crescent Moon
  // =========================================================================
  if (animType === 'STARRY_NIGHT') {
    const twinkle1 = sway.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1.0] });
    const twinkle2 = sway.interpolate({ inputRange: [0, 1], outputRange: [1.0, 0.35] });

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* Radiant Crescent Moon */}
        <Animated.View
          style={[
            styles.cornerFlourish,
            {
              top: 50,
              right: 18,
              opacity: twinkle1,
              transform: [{ scale: swayScale }],
            },
          ]}
        >
          <Text style={{ fontSize: 36 }}>🌙</Text>
        </Animated.View>

        {/* Night Owl in Opposite Corner */}
        <Animated.View
          style={[
            styles.cornerFlourish,
            {
              top: 50,
              left: 18,
              opacity: 0.85,
              transform: [{ rotate: swayRotate }],
            },
          ]}
        >
          <Text style={{ fontSize: 28 }}>🦉</Text>
        </Animated.View>

        {/* Twinkling Celestial Stars */}
        <Animated.View style={[styles.star, { top: 95, left: SCREEN_WIDTH * 0.18, opacity: twinkle1 }]}>
          <Text style={{ fontSize: 20 }}>✨</Text>
        </Animated.View>
        <Animated.View style={[styles.star, { top: 140, right: SCREEN_WIDTH * 0.22, opacity: twinkle2 }]}>
          <Text style={{ fontSize: 22 }}>⭐</Text>
        </Animated.View>
        <Animated.View style={[styles.star, { top: 240, left: SCREEN_WIDTH * 0.28, opacity: twinkle2 }]}>
          <Text style={{ fontSize: 18 }}>✨</Text>
        </Animated.View>
        <Animated.View style={[styles.star, { bottom: 220, right: SCREEN_WIDTH * 0.16, opacity: twinkle1 }]}>
          <Text style={{ fontSize: 22 }}>⭐</Text>
        </Animated.View>
        <Animated.View style={[styles.star, { bottom: 120, left: SCREEN_WIDTH * 0.32, opacity: twinkle2 }]}>
          <Text style={{ fontSize: 20 }}>✨</Text>
        </Animated.View>
      </View>
    );
  }

  // =========================================================================
  // 7. SUMMER (Grishsho) & LIGHT - Pulsing Radiant Sun, Mango Blossoms & Eagle
  // =========================================================================
  const eagleX = glide1.interpolate({
    inputRange: [0, 1],
    outputRange: [-60, SCREEN_WIDTH + 60],
  });

  const summerParticles = [
    { val: p1, left: SCREEN_WIDTH * 0.12, emoji: '🌺', size: 24 }, // Krishnachura bloom
    { val: p2, left: SCREEN_WIDTH * 0.30, emoji: '🥭', size: 22 }, // Summer mango blossom
    { val: p3, left: SCREEN_WIDTH * 0.50, emoji: '✨', size: 20 },
    { val: p4, left: SCREEN_WIDTH * 0.70, emoji: '🌺', size: 24 },
    { val: p5, left: SCREEN_WIDTH * 0.86, emoji: '🥭', size: 22 },
    { val: p6, left: SCREEN_WIDTH * 0.40, emoji: '✨', size: 20 },
  ];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Radiant Sun Pulsing in Top Right */}
      <Animated.View
        style={[
          styles.sunGlow,
          {
            top: 45,
            right: 18,
            transform: [{ scale: swayScale }, { rotate: swayRotate }],
            opacity: 0.90,
          },
        ]}
      >
        <Text style={{ fontSize: 38 }}>☀️</Text>
      </Animated.View>

      {/* Soaring Eagle gliding across upper sky */}
      <Animated.View
        style={[
          styles.cloud,
          {
            top: 95,
            transform: [{ translateX: eagleX }],
            opacity: 0.85,
          },
        ]}
      >
        <Text style={{ fontSize: 28 }}>🦅</Text>
      </Animated.View>

      {/* Drifting Krishnachura blossoms & Mango fruits */}
      {summerParticles.map((item, idx) => {
        const translateY = item.val.interpolate({
          inputRange: [0, 1],
          outputRange: [-30, SCREEN_HEIGHT + 30],
        });
        const opacity = item.val.interpolate({
          inputRange: [0, 0.12, 0.88, 1],
          outputRange: [0, 0.85, 0.85, 0],
        });

        return (
          <Animated.View
            key={idx}
            style={[
              styles.particle,
              {
                left: item.left,
                opacity,
                transform: [{ translateY }, { translateX: swayX }, { rotate: swayRotate }],
              },
            ]}
          >
            <Text style={{ fontSize: item.size }}>{item.emoji}</Text>
          </Animated.View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  raindrop: {
    position: 'absolute',
    top: 0,
    width: 2.5,
    borderRadius: 2,
  },
  particle: {
    position: 'absolute',
    top: 0,
  },
  butterflyWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  cloud: {
    position: 'absolute',
    left: 0,
  },
  cornerFlourish: {
    position: 'absolute',
  },
  star: {
    position: 'absolute',
  },
  sunGlow: {
    position: 'absolute',
  },
});
