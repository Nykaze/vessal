import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { LoginScreen } from './src/screens/LoginScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { FeedbackScreen } from './src/screens/FeedbackScreen';
import { CampaignsScreen } from './src/screens/CampaignsScreen';
import { CampaignWorkspaceScreen } from './src/screens/CampaignWorkspaceScreen';
import { CampaignWithRole } from './src/types/domain';
import {
  AppliedOtaNotice,
  fetchSilentOtaUpdate,
  getUnseenOtaNotice,
  markOtaNoticeSeen,
} from './src/services/otaUpdates';
import { UpdateNoticeBanner } from './src/components/common/UpdateNoticeBanner';
import {
  ApkReleaseInfo,
  checkLatestApkRelease,
  snoozeApkVersion,
} from './src/services/apkReleaseCheck';
import { ApkUpdateModal } from './src/components/common/ApkUpdateModal';
import { colors } from './src/theme/tokens';

export type RootStackParamList = {
  Campaigns: undefined;
  CampaignWorkspace: { campaign: CampaignWithRole };
  Profile: undefined;
  Feedback: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const vessalNavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accentPrimary,
    background: colors.bgBase,
    card: colors.bgSurface,
    text: colors.textPrimary,
    border: colors.borderSubtle,
    notification: colors.accentPrimary,
  },
};

function AppNavigator() {
  const { session, loading } = useAuth();
  const [otaNotice, setOtaNotice] = useState<AppliedOtaNotice | null>(null);
  const [apkRelease, setApkRelease] = useState<ApkReleaseInfo | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const notice = await getUnseenOtaNotice();
      if (active && notice) setOtaNotice(notice);
      fetchSilentOtaUpdate();
      const latest = await checkLatestApkRelease();
      if (active && latest) setApkRelease(latest);
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={colors.accentPrimary} />
      </View>
    );
  }

  if (!session) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgBase }}>
        {otaNotice ? (
          <UpdateNoticeBanner
            releaseNotes={otaNotice.releaseNotes}
            onDismiss={() => {
              const id = otaNotice.updateId;
              setOtaNotice(null);
              markOtaNoticeSeen(id);
            }}
          />
        ) : null}
        <LoginScreen />
        <ApkUpdateModal
          release={apkRelease}
          onDismiss={() => {
            if (apkRelease) snoozeApkVersion(apkRelease.version);
            setApkRelease(null);
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgBase }}>
      {otaNotice ? (
        <UpdateNoticeBanner
          releaseNotes={otaNotice.releaseNotes}
          onDismiss={() => {
            const id = otaNotice.updateId;
            setOtaNotice(null);
            markOtaNoticeSeen(id);
          }}
        />
      ) : null}
      <NavigationContainer theme={vessalNavTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="Campaigns">
          {({ navigation }) => (
            <CampaignsScreen
              onOpenCampaign={(campaign) =>
                navigation.navigate('CampaignWorkspace', { campaign })
              }
              onOpenProfile={() => navigation.navigate('Profile')}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="CampaignWorkspace">
          {({ route, navigation }) => (
            <CampaignWorkspaceScreen
              initialCampaign={route.params.campaign}
              onBack={() => navigation.goBack()}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Profile">
          {({ navigation }) => (
            <ProfileScreen
              onBack={() => navigation.goBack()}
              onOpenFeedback={() => navigation.navigate('Feedback')}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Feedback">
          {({ navigation }) => <FeedbackScreen onBack={() => navigation.goBack()} />}
        </Stack.Screen>
      </Stack.Navigator>
      </NavigationContainer>
      <ApkUpdateModal
        release={apkRelease}
        onDismiss={() => {
          if (apkRelease) snoozeApkVersion(apkRelease.version);
          setApkRelease(null);
        }}
      />
    </View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style="light" />
          <AppNavigator />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
