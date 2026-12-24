import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdrasPatternStrip } from '@/components/adras-pattern-strip';
import { AppButton } from '@/components/app-button';
import { radius, spacing, typography } from '@/constants/theme';
import { useBookingDraft } from '@/context/booking-draft-context';
import { useTheme } from '@/context/theme-context';
import { MENU_ITEMS } from '@/data/menu';
import { TABLES } from '@/data/tables';
import { startCookingTime, total } from '@/services/booking-service';
import { loadBookings } from '@/services/storage';
import type { Booking } from '@/types/models';
import { formatBookingDate } from '@/utils/date';
import {
  formatConfirmationNumber,
  formatGuests,
  formatPrice,
} from '@/utils/format';

export default function BookingConfirmedScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { resetDraft } = useBookingDraft();
  const params = useLocalSearchParams();
  const rawId = params.id;
  const bookingId = Array.isArray(rawId) ? rawId[0] : (rawId ?? '');

  const [booking, setBooking] = useState<Booking | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let isActive = true;

    async function loadBooking() {
      const savedBookings = await loadBookings();

      if (!isActive) {
        return;
      }

      setBooking(
        savedBookings.find((entry) => entry.id === bookingId) ?? null,
      );
      setLoaded(true);
    }

    loadBooking();

    return () => {
      isActive = false;
    };
  }, [bookingId]);

  // Reset the booking draft when the guest leaves this screen, however they
  // leave it (buttons, browser back or the phone's back gesture).
  useFocusEffect(
    useCallback(() => {
      return () => {
        resetDraft();
      };
    }, [resetDraft]),
  );

  function handleViewBookings() {
    resetDraft();
    router.replace('/bookings');
  }

  function handleBackHome() {
    resetDraft();
    router.replace('/');
  }

  if (!loaded) {
    return (
      <SafeAreaView
        style={[styles.screen, { backgroundColor: colors.background }]}
        edges={['top', 'left', 'right', 'bottom']}
      >
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (booking === null) {
    return (
      <SafeAreaView
        style={[styles.screen, { backgroundColor: colors.background }]}
        edges={['top', 'left', 'right', 'bottom']}
      >
        <View style={styles.centerState}>
          <Ionicons
            name="receipt-outline"
            size={56}
            color={colors.textMuted}
          />
          <Text style={[styles.notFoundTitle, { color: colors.text }]}>
            Booking not found
          </Text>
          <Text style={[styles.notFoundText, { color: colors.textMuted }]}>
            We could not find this booking on this phone.
          </Text>
          <AppButton
            label="Back to Home"
            icon="home-outline"
            onPress={handleBackHome}
            style={styles.notFoundButton}
          />
        </View>
      </SafeAreaView>
    );
  }

  const table = TABLES.find((entry) => entry.id === booking.tableId);
  const preOrder = booking.preOrder;
  const items = preOrder !== undefined ? preOrder.items : [];
  const orderTotal = total(items);
  const kitchenStart = startCookingTime(booking.time, items);
  const notes = preOrder !== undefined ? preOrder.notes.trim() : '';

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <AdrasPatternStrip height={16} style={styles.strip} />

          <View style={styles.confirmHeader}>
            <View
              style={[
                styles.checkCircle,
                { backgroundColor: colors.surface, borderColor: colors.success },
              ]}
            >
              <Ionicons name="checkmark" size={42} color={colors.success} />
            </View>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: colors.text }]}
            >
              Booking confirmed
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Your table is reserved. We look forward to welcoming you.
            </Text>
          </View>

          <View
            style={[
              styles.numberCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.numberLabel, { color: colors.textMuted }]}>
              Confirmation number
            </Text>
            <Text style={[styles.numberValue, { color: colors.accent }]}>
              {formatConfirmationNumber(booking.confirmationNumber)}
            </Text>
            <Text style={[styles.numberName, { color: colors.text }]}>
              Booked for {booking.customer.name}
            </Text>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.infoRow}>
              <View
                style={[
                  styles.infoIcon,
                  { backgroundColor: colors.background },
                ]}
              >
                <Ionicons
                  name="calendar-outline"
                  size={22}
                  color={colors.accent}
                />
              </View>
              <View style={styles.infoText}>
                <Text style={[styles.infoMain, { color: colors.text }]}>
                  {formatBookingDate(booking.date)} · {booking.time}
                </Text>
                <Text style={[styles.infoSub, { color: colors.textMuted }]}>
                  {formatGuests(booking.guests)}
                </Text>
              </View>
            </View>

            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />

            <View style={styles.infoRow}>
              <View
                style={[
                  styles.infoIcon,
                  { backgroundColor: colors.background },
                ]}
              >
                <Ionicons
                  name="restaurant-outline"
                  size={22}
                  color={colors.accent}
                />
              </View>
              <View style={styles.infoText}>
                <Text style={[styles.infoMain, { color: colors.text }]}>
                  Table #{table?.number ?? '—'}
                </Text>
                <Text style={[styles.infoSub, { color: colors.textMuted }]}>
                  Held for 2 hours
                </Text>
              </View>
            </View>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {preOrder !== undefined ? (
              <>
                <View style={styles.preOrderHeader}>
                  <Ionicons
                    name="bag-handle-outline"
                    size={22}
                    color={colors.accent}
                  />
                  <Text style={[styles.preOrderTitle, { color: colors.text }]}>
                    Pre-order
                  </Text>
                </View>

                {items.map((orderItem) => {
                  const menuItem = MENU_ITEMS.find(
                    (entry) => entry.id === orderItem.menuItemId,
                  );

                  if (menuItem === undefined) {
                    return null;
                  }

                  return (
                    <View key={orderItem.id} style={styles.itemRow}>
                      <Text style={[styles.itemName, { color: colors.text }]}>
                        {orderItem.quantity} × {menuItem.name}
                      </Text>
                      <Text style={[styles.itemPrice, { color: colors.text }]}>
                        {formatPrice(menuItem.price * orderItem.quantity)}
                      </Text>
                    </View>
                  );
                })}

                <View
                  style={[styles.divider, { backgroundColor: colors.border }]}
                />

                <View style={styles.itemRow}>
                  <Text style={[styles.totalLabel, { color: colors.text }]}>
                    Total
                  </Text>
                  <Text style={[styles.totalValue, { color: colors.accent }]}>
                    {formatPrice(orderTotal)}
                  </Text>
                </View>

                <View
                  style={[
                    styles.kitchenBox,
                    { backgroundColor: colors.background },
                  ]}
                >
                  <View style={styles.kitchenRow}>
                    <Ionicons
                      name="flame-outline"
                      size={20}
                      color={colors.accent}
                    />
                    <Text
                      style={[styles.kitchenLabel, { color: colors.text }]}
                    >
                      Kitchen starts
                    </Text>
                    <Text
                      style={[styles.kitchenTime, { color: colors.accent }]}
                    >
                      {kitchenStart}
                    </Text>
                  </View>
                  <Text style={[styles.infoSub, { color: colors.textMuted }]}>
                    Ready by {booking.time}
                  </Text>
                </View>

                {notes !== '' ? (
                  <View style={styles.notesRow}>
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={20}
                      color={colors.textMuted}
                    />
                    <Text style={[styles.notesText, { color: colors.textMuted }]}>
                      {notes}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.infoRow}>
                <View
                  style={[
                    styles.infoIcon,
                    { backgroundColor: colors.background },
                  ]}
                >
                  <Ionicons
                    name="restaurant-outline"
                    size={22}
                    color={colors.textMuted}
                  />
                </View>
                <View style={styles.infoText}>
                  <Text style={[styles.infoMain, { color: colors.text }]}>
                    No pre-order
                  </Text>
                  <Text style={[styles.infoSub, { color: colors.textMuted }]}>
                    Your table is booked. Order when you arrive.
                  </Text>
                </View>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
          },
        ]}
      >
        <View style={styles.footerInner}>
          <AppButton
            label="View my bookings"
            icon="calendar-outline"
            onPress={handleViewBookings}
          />
          <AppButton
            label="Back to Home"
            icon="home-outline"
            variant="secondary"
            onPress={handleBackHome}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingBottom: spacing.xl,
  },
  content: {
    width: '100%',
    maxWidth: 560,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.xl,
  },
  strip: {
    borderRadius: radius.sm,
  },
  confirmHeader: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  checkCircle: {
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: radius.pill,
    marginBottom: spacing.xs,
  },
  title: {
    fontSize: typography.largeHeading,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: typography.body,
    lineHeight: 27,
    textAlign: 'center',
  },
  numberCard: {
    alignItems: 'center',
    gap: 6,
    padding: spacing.xl,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  numberLabel: {
    fontSize: typography.meta,
  },
  numberValue: {
    fontSize: typography.largeHeading,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  numberName: {
    fontSize: typography.meta,
    fontWeight: '600',
    textAlign: 'center',
  },
  card: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  infoIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  infoText: {
    flex: 1,
    gap: 2,
  },
  infoMain: {
    fontSize: typography.body,
    lineHeight: 26,
    fontWeight: '700',
  },
  infoSub: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  divider: {
    height: 1,
  },
  preOrderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  preOrderTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemName: {
    flex: 1,
    fontSize: typography.body,
    lineHeight: 25,
    fontWeight: '500',
  },
  itemPrice: {
    fontSize: typography.meta,
    lineHeight: 25,
    fontWeight: '600',
  },
  totalLabel: {
    fontSize: typography.button,
    fontWeight: '700',
  },
  totalValue: {
    fontSize: typography.subheading,
    fontWeight: '800',
  },
  kitchenBox: {
    padding: spacing.md,
    gap: spacing.xs,
    borderRadius: radius.lg,
  },
  kitchenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  kitchenLabel: {
    flex: 1,
    fontSize: typography.body,
    fontWeight: '600',
  },
  kitchenTime: {
    fontSize: typography.subheading,
    fontWeight: '800',
  },
  notesRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  notesText: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 22,
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  footerInner: {
    width: '100%',
    maxWidth: 512,
    alignSelf: 'center',
    gap: spacing.md,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  notFoundTitle: {
    fontSize: typography.heading,
    fontWeight: '800',
    textAlign: 'center',
  },
  notFoundText: {
    fontSize: typography.body,
    lineHeight: 27,
    textAlign: 'center',
  },
  notFoundButton: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
    maxWidth: 400,
    width: '100%',
  },
});
