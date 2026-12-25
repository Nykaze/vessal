import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { LoginScreen } from './src/screens/LoginScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { CampaignsScreen } from './src/screens/CampaignsScreen';
import { CampaignWorkspaceScreen } from './src/screens/CampaignWorkspaceScreen';
import { CampaignWithRole } from './src/types/domain';
import { colors } from './src/theme/tokens';

export type RootStackParamList = {
  Campaigns: undefined;
  CampaignWorkspace: { campaign: CampaignWithRole };
  Profile: undefined;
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

  if (loading) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={colors.accentPrimary} />
      </View>
    );
  }

  if (!session) {
    return <LoginScreen />;
  }

  return (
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
          {({ navigation }) => <ProfileScreen onBack={() => navigation.goBack()} />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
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
