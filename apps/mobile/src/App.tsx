import React, { useEffect } from 'react';
import { StatusBar, Platform, PermissionsAndroid, Alert } from 'react-native';
import { AppProvider, useApp } from './app/AppProvider';
import { Navigation } from './app/Navigation';
import { ErrorBoundary } from './shared/components/ErrorBoundary';
import { DiagnosticErrorModal } from './shared/components/DiagnosticErrorModal';
import { FamilyAlertModal } from './shared/components/FamilyAlertModal';
import { CallScreen } from './features/call/CallScreen';

const ThemedStatusBar: React.FC = () => {
  const { colors } = useApp();
  return (
    <StatusBar
      barStyle={colors.isDark ? 'light-content' : 'dark-content'}
      backgroundColor={colors.surface}
    />
  );
};

const MainAppContent: React.FC = () => {
  return (
    <>
      <Navigation />
      <CallScreen />
    </>
  );
};

export const App: React.FC = () => {
  useEffect(() => {
    // Note for iOS: Ensure Info.plist specifies:
    // - NSMicrophoneUsageDescription (Audio calls & voice notes)
    // - NSCameraUsageDescription (Video calls & family moments)
    // - NSLocalNetworkUsageDescription (P2P Wi-Fi discovery & local vault sync)
    // - NSLocationWhenInUseUsageDescription (Emergency SOS & live location sharing)
    if (Platform.OS === 'android') {
      const requestAppPermissions = async () => {
        try {
          const perms: any[] = [
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
            PermissionsAndroid.PERMISSIONS.CAMERA,
          ];
          const androidVersion = parseInt(String(Platform.Version), 10);
          if (androidVersion >= 33) {
            perms.push('android.permission.POST_NOTIFICATIONS');
            perms.push('android.permission.NEARBY_WIFI_DEVICES');
          }
          const results = await PermissionsAndroid.requestMultiple(perms);
          const fineLocPerm = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
          if (
            fineLocPerm &&
            (results[fineLocPerm] === PermissionsAndroid.RESULTS.DENIED ||
              results[fineLocPerm] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)
          ) {
            Alert.alert(
              'Location Permission Required',
              'Location permission is required for Emergency SOS alerts and live location sharing with your family over the local network.'
            );
          }
        } catch (e) {
          console.warn('Runtime permission request warning:', e);
        }
      };
      requestAppPermissions();
    }
  }, []);

  return (
    <ErrorBoundary>
      <AppProvider>
        <ThemedStatusBar />
        <MainAppContent />
        <DiagnosticErrorModal />
        <FamilyAlertModal />
      </AppProvider>
    </ErrorBoundary>
  );
};

export default App;
