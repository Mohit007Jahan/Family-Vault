import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { AppState, AppStateStatus, View, ActivityIndicator, Text, StyleSheet, Image, Appearance, NativeModules } from 'react-native';

// Ensure NativeModules is universally accessible to all packages and background services
if (typeof globalThis !== 'undefined' && NativeModules) {
  (globalThis as any).NativeModules = NativeModules;
}
if (typeof global !== 'undefined' && NativeModules) {
  (global as any).NativeModules = NativeModules;
}
import { ServiceContainer } from '@familyvault/core';
import { ThemeId, TransportType } from '@familyvault/shared-types';
import { ThemeColors, TranslationDictionary, SeasonMotif } from '@familyvault/core';
import { FamilyVaultLogo } from '../shared/components/FamilyVaultLogo';

interface AppContextValue {
  services: ServiceContainer;
  themeId: ThemeId;
  colors: ThemeColors;
  motif: SeasonMotif;
  setTheme: (id: ThemeId) => void;
  lang: 'en' | 'bn';
  setLang: (lang: 'en' | 'bn') => void;
  t: TranslationDictionary;
  activeTransport: TransportType;
  isUnlocked: boolean;
  unlockApp: () => void;
  lockApp: () => void;
  isReady: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [services] = useState(() => new ServiceContainer());
  const [themeId, setThemeId] = useState<ThemeId>(services.theme.getThemeId());
  const [lang, setLangState] = useState<'en' | 'bn'>(services.localization.getLanguage());
  const [activeTransport, setActiveTransport] = useState<TransportType>(services.transport.getActiveTransportType());
  const [isUnlocked, setIsUnlocked] = useState<boolean>(services.auth.isAppUnlocked());
  const [isReady, setIsReady] = useState<boolean>(false);

  const lockApp = useCallback(() => {
    services.auth.lockApp();
    services.vault.setDuressMode(false);
    setIsUnlocked(false);
  }, [services]);

  const unlockApp = useCallback(() => {
    services.auth.unlockApp();
    if (services.auth.isDuressMode()) {
      services.vault.setDuressMode(true);
    } else {
      services.vault.setDuressMode(false);
    }
    setIsUnlocked(true);
  }, [services]);

  const setTheme = useCallback((id: ThemeId) => {
    services.theme.setTheme(id);
    setThemeId(id);
  }, [services]);

  const setLang = useCallback((newLang: 'en' | 'bn') => {
    services.localization.setLanguage(newLang);
    setLangState(newLang);
  }, [services]);

  // Ensure services are initialized and repositories hydrated before marking ready
  useEffect(() => {
    let isMounted = true;
    const initialize = async () => {
      try {
        if (typeof (services as any).init === 'function') {
          await (services as any).init();
        }
        try {
          const fam = await services.familyRepo.getFamily();
          const user = await services.userRepo.getCurrentUser();
          const dev = await services.deviceRepo.getCurrentDevice();
          if (fam) {
            (services.transport as any).setBeaconMetadata?.(
              fam.id,
              fam.name,
              '',
              dev?.id,
              user?.id,
              user?.fullName,
              user?.familyNickname,
              fam.ownerUserId === user?.id ? 'OWNER' : 'MEMBER'
            );
            const storedRelayUrl = NativeModules.NativeStorageModule?.getItem('fv_relay_url');
            const storedRelayEnabled = NativeModules.NativeStorageModule?.getItem('fv_relay_enabled');
            if (storedRelayUrl && storedRelayUrl.trim()) {
              (services.transport as any).setRelayConfig?.(
                storedRelayUrl.trim(),
                storedRelayEnabled !== 'false',
                fam.id
              );
            }
          }
        } catch {}
      } catch (err) {
        console.warn('[AppProvider] ServiceContainer initialization warning:', err);
      } finally {
        if (isMounted) {
          setThemeId(services.theme.getThemeId());
          setLangState(services.localization.getLanguage());
          setIsReady(true);
          // Initial outbox sweep for unacknowledged messages upon vault ready
          services.chat.flushOutbox?.().catch(() => {});
        }
      }
    };
    initialize();
    return () => {
      isMounted = false;
    };
  }, [services]);

  // Synchronize theme and language state dynamically when services change
  useEffect(() => {
    const unsubTheme = services.theme.addChangeListener((id) => {
      setThemeId(id);
    });
    const unsubLang = (services.localization as any).addChangeListener?.((l: 'en' | 'bn') => {
      setLangState(l);
    });
    return () => {
      unsubTheme();
      if (typeof unsubLang === 'function') unsubLang();
    };
  }, [services]);

  // High-reliability AppState auto-lock: measures wall-clock background duration against user setting
  useEffect(() => {
    let lastBackgroundTime: number | null = null;

    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background') {
        lastBackgroundTime = Date.now();

        // Read user's auto-lock timeout setting (default 300s = 5m, 0 = immediate, -1 = never)
        let timeoutSec = 300;
        try {
          const stored = NativeModules.NativeStorageModule?.getItem('fv_autolock_timeout');
          if (stored !== null && stored !== undefined && stored !== '') {
            timeoutSec = parseInt(stored, 10);
          }
        } catch {}

        if (timeoutSec === 0 && services.auth.isAppUnlocked()) {
          services.auth.hasPin().then(hasPin => {
            if (hasPin) lockApp();
          }).catch(() => {});
        }
      } else if (nextState === 'active') {
        if (lastBackgroundTime !== null) {
          const elapsedSec = (Date.now() - lastBackgroundTime) / 1000;
          lastBackgroundTime = null;

          let timeoutSec = 300;
          try {
            const stored = NativeModules.NativeStorageModule?.getItem('fv_autolock_timeout');
            if (stored !== null && stored !== undefined && stored !== '') {
              timeoutSec = parseInt(stored, 10);
            }
          } catch {}

          if (timeoutSec >= 0 && elapsedSec >= timeoutSec && services.auth.isAppUnlocked()) {
            services.auth.hasPin().then(hasPin => {
              if (hasPin) lockApp();
            }).catch(() => {});
          }
        }
        // Immediately sync pending/unacknowledged outbox messages when app returns to active foreground
        services.chat.flushOutbox?.().catch(() => {});
      }
    });

    return () => {
      subscription.remove();
    };
  }, [lockApp, services]);

  // P2P network discovery with 1000ms delay to allow permissions to complete
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let isCancelled = false;

    timer = setTimeout(() => {
      if (isCancelled) return;
      services.transport.startDiscovery().catch(err => {
        console.warn('[P2P] Start discovery warning:', err);
      });
    }, 1000);

    const unsubscribe = services.transport.onPeerDiscovered(() => {
      setActiveTransport(services.transport.getActiveTransportType());
    });

    return () => {
      isCancelled = true;
      if (timer) clearTimeout(timer);
      unsubscribe();
      // Ensure stopDiscovery is awaited properly in cleanup
      (async () => {
        try {
          await services.transport.stopDiscovery();
        } catch (err) {
          console.warn('[P2P] Stop discovery cleanup warning:', err);
        }
      })();
    };
  }, [services]);

  const value: AppContextValue = useMemo(() => ({
    services,
    themeId,
    colors: services.theme.getColors(),
    motif: services.theme.getMotif(themeId),
    setTheme,
    lang,
    setLang,
    t: services.localization.t(),
    activeTransport,
    isUnlocked,
    unlockApp,
    lockApp,
    isReady,
  }), [
    services,
    themeId,
    lang,
    activeTransport,
    isUnlocked,
    unlockApp,
    lockApp,
    setTheme,
    setLang,
    isReady,
  ]);

  // Listen to system theme appearance changes when AUTO mode is set
  useEffect(() => {
    const sub = Appearance.addChangeListener(() => {
      if (themeId === ThemeId.AUTO) {
        // Trigger re-render to update getColors()
        setThemeId(ThemeId.AUTO);
      }
    });
    return () => sub.remove();
  }, [themeId]);

  return (
    <AppContext.Provider value={value}>
      {isReady ? children : (
        <View style={loadingStyles.container}>
          <FamilyVaultLogo size="xl" style={{ marginBottom: 16 }} />
          <Text style={loadingStyles.text}>FamilyVault</Text>
          <Text style={loadingStyles.sub}>Security-First • Local-First • Encrypted</Text>
          <ActivityIndicator size="large" color="#38BDF8" style={{ marginTop: 24 }} />
        </View>
      )}
    </AppContext.Provider>
  );
};

const loadingStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  logo: {
    width: 96,
    height: 96,
    borderRadius: 48,
    marginBottom: 16,
  },
  text: {
    color: '#F8FAFC',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  sub: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
    textAlign: 'center',
  },
});


export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return ctx;
};
