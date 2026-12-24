import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { BookingDraftProvider } from '@/context/booking-draft-context';
import { ThemeProvider, useTheme } from '@/context/theme-context';

// Keep the splash screen visible until the saved theme preference has loaded.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <ThemeProvider>
      <BookingDraftProvider>
        <AppNavigator />
      </BookingDraftProvider>
    </ThemeProvider>
  );
}

function AppNavigator() {
  const { colors, mode } = useTheme();

  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="book-table" options={{ headerShown: false }} />
        <Stack.Screen name="pre-order" options={{ headerShown: false }} />
        <Stack.Screen name="menu/[id]" options={{ headerShown: false }} />
        <Stack.Screen
          name="booking-confirmed/[id]"
          options={{ headerShown: false }}
        />
      </Stack>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
