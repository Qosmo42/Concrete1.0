import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { Colors } from '@/constants/theme';
import { BookingsProvider } from '@/context/BookingsContext';

export default function RootLayout() {
  return (
    <BookingsProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: Colors.surface },
          headerTintColor: Colors.primary,
          headerTitleStyle: {
            fontWeight: '700',
            fontSize: 19,
            color: Colors.text,
          },
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="dish/[id]"
          options={{ title: 'Dish Details', headerBackTitle: 'Menu' }}
        />
        <Stack.Screen
          name="book"
          options={{ title: 'Book a Table', headerBackTitle: 'Back' }}
        />
        <Stack.Screen
          name="pre-order"
          options={{ title: 'Pre-order Dishes', headerBackTitle: 'Back' }}
        />
        <Stack.Screen
          name="booking-confirmed"
          options={{
            title: 'Booking Confirmed',
            headerBackVisible: false,
            headerLeft: () => null,
          }}
        />
      </Stack>
    </BookingsProvider>
  );
}
