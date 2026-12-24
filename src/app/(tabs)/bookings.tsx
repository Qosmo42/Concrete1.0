import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/app-button';
import {
  radius,
  spacing,
  typography,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/context/theme-context';
import { MENU_ITEMS } from '@/data/menu';
import { TABLES } from '@/data/tables';
import { total } from '@/services/booking-service';
import { loadBookings, saveBookings } from '@/services/storage';
import type { Booking } from '@/types/models';
import {
  formatBookingDate,
  getBookingStartDate,
  hasBookingPassed,
} from '@/utils/date';
import {
  formatConfirmationNumber,
  formatGuests,
  formatPrice,
} from '@/utils/format';

type BookingBadge = 'Confirmed' | 'Cancelled' | 'Past';

function getBookingBadge(booking: Booking, isPast: boolean): BookingBadge {
  if (booking.status === 'cancelled') {
    return 'Cancelled';
  }

  if (isPast) {
    return 'Past';
  }

  return 'Confirmed';
}

function getBadgeColors(badge: BookingBadge, colors: ThemeColors) {
  if (badge === 'Confirmed') {
    return {
      backgroundColor: colors.badgeConfirmedBackground,
      textColor: colors.badgeConfirmedText,
    };
  }

  if (badge === 'Cancelled') {
    return {
      backgroundColor: colors.badgeCancelledBackground,
      textColor: colors.badgeCancelledText,
    };
  }

  return { backgroundColor: colors.border, textColor: colors.text };
}

type BookingCardProps = {
  booking: Booking;
  isPast: boolean;
  onAskCancel: (booking: Booking) => void;
};

function BookingCard({ booking, isPast, onAskCancel }: BookingCardProps) {
  const { colors } = useTheme();
  const table = TABLES.find((entry) => entry.id === booking.tableId);
  const badge = getBookingBadge(booking, isPast);
  const badgeColors = getBadgeColors(badge, colors);
  const items = booking.preOrder?.items ?? [];
  const orderTotal = total(items);
  const canCancel = booking.status === 'confirmed' && !isPast;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.cardTopRow}>
        <View
          style={[styles.badge, { backgroundColor: badgeColors.backgroundColor }]}
        >
          <Text style={[styles.badgeText, { color: badgeColors.textColor }]}>
            {badge}
          </Text>
        </View>
        <Text style={[styles.confirmation, { color: colors.textMuted }]}>
          {formatConfirmationNumber(booking.confirmationNumber)}
        </Text>
      </View>

      <View style={styles.cardMain}>
        <Text style={[styles.cardDate, { color: colors.text }]}>
          {formatBookingDate(booking.date)} · {booking.time}
        </Text>
        <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
          {formatGuests(booking.guests)} · Table #{table?.number ?? '—'}
        </Text>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      {booking.preOrder !== undefined && items.length > 0 ? (
        <View
          style={[styles.orderBlock, { backgroundColor: colors.background }]}
        >
          <Text style={[styles.orderLabel, { color: colors.textMuted }]}>
            Pre-order
          </Text>

          {items.map((orderItem) => {
            const menuItem = MENU_ITEMS.find(
              (entry) => entry.id === orderItem.menuItemId,
            );

            if (menuItem === undefined) {
              return null;
            }

            return (
              <View key={orderItem.id} style={styles.orderRow}>
                <Text style={[styles.orderItemName, { color: colors.text }]}>
                  {orderItem.quantity} × {menuItem.name}
                </Text>
                <Text style={[styles.orderItemPrice, { color: colors.text }]}>
                  {formatPrice(menuItem.price * orderItem.quantity)}
                </Text>
              </View>
            );
          })}

          <View style={styles.orderRow}>
            <Text style={[styles.orderTotalLabel, { color: colors.text }]}>
              Total
            </Text>
            <Text style={[styles.orderTotalValue, { color: colors.accent }]}>
              {formatPrice(orderTotal)}
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.noPreOrderRow}>
          <Ionicons
            name="restaurant-outline"
            size={19}
            color={colors.textMuted}
          />
          <Text style={[styles.noPreOrder, { color: colors.textMuted }]}>
            No pre-order
          </Text>
        </View>
      )}

      {canCancel ? (
        <AppButton
          label="Cancel booking"
          icon="close-circle-outline"
          variant="danger"
          onPress={() => onAskCancel(booking)}
        />
      ) : null}
    </View>
  );
}

export default function BookingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Reload saved bookings every time this tab gets focus.
  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      setNow(new Date());
      loadBookings().then((savedBookings) => {
        if (!isActive) {
          return;
        }

        setBookings(savedBookings);
        setLoaded(true);
      });

      return () => {
        isActive = false;
      };
    }, []),
  );

  const upcoming = bookings
    .filter((booking) => !hasBookingPassed(booking.date, booking.time, now))
    .sort(
      (a, b) =>
        getBookingStartDate(a.date, a.time).getTime() -
        getBookingStartDate(b.date, b.time).getTime(),
    );

  const past = bookings
    .filter((booking) => hasBookingPassed(booking.date, booking.time, now))
    .sort(
      (a, b) =>
        getBookingStartDate(b.date, b.time).getTime() -
        getBookingStartDate(a.date, a.time).getTime(),
    );

  const cancelTable =
    bookingToCancel !== null
      ? TABLES.find((entry) => entry.id === bookingToCancel.tableId)
      : undefined;

  function closeCancelDialog() {
    if (!cancelling) {
      setBookingToCancel(null);
    }
  }

  async function confirmCancel() {
    if (bookingToCancel === null || cancelling) {
      return;
    }

    setCancelling(true);

    try {
      const latestBookings = await loadBookings();
      const updatedBookings: Booking[] = latestBookings.map((entry) =>
        entry.id === bookingToCancel.id
          ? { ...entry, status: 'cancelled' as const }
          : entry,
      );

      await saveBookings(updatedBookings);
      setBookings(updatedBookings);
      setBookingToCancel(null);
      setNow(new Date());
    } finally {
      setCancelling(false);
    }
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={styles.frame}>
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            My bookings
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Your tables and pre-orders in one place.
          </Text>
        </View>

        {!loaded ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : bookings.length === 0 ? (
          <View style={styles.emptyState}>
            <View
              style={[
                styles.emptyIcon,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Ionicons
                name="calendar-outline"
                size={40}
                color={colors.accent}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              No bookings yet
            </Text>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Reserve a table and your confirmation will appear here.
            </Text>
            <AppButton
              label="Book a table"
              icon="calendar-outline"
              onPress={() => router.push('/book-table')}
              style={styles.emptyButton}
            />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {upcoming.length > 0 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Confirmed
                </Text>
                {upcoming.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    isPast={false}
                    onAskCancel={setBookingToCancel}
                  />
                ))}
              </View>
            ) : null}

            {past.length > 0 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Past
                </Text>
                {past.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    isPast
                    onAskCancel={setBookingToCancel}
                  />
                ))}
              </View>
            ) : null}
          </ScrollView>
        )}
      </View>

      <Modal
        visible={bookingToCancel !== null}
        transparent
        animationType="fade"
        onRequestClose={closeCancelDialog}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.scrim }]}>
          <View
            accessibilityViewIsModal
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[styles.modalIcon, { backgroundColor: colors.background }]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={32}
                color={colors.danger}
              />
            </View>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Cancel this booking?
            </Text>
            <Text style={[styles.modalText, { color: colors.textMuted }]}>
              Are you sure?{' '}
              {bookingToCancel !== null
                ? `Table #${cancelTable?.number ?? '—'} on ${formatBookingDate(bookingToCancel.date)} at ${bookingToCancel.time} will be released for other guests.`
                : ''}
            </Text>
            <View style={styles.modalActions}>
              <AppButton
                label="Keep booking"
                variant="secondary"
                onPress={closeCancelDialog}
                disabled={cancelling}
              />
              <AppButton
                label="Yes, cancel"
                variant="danger"
                onPress={confirmCancel}
                loading={cancelling}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
  title: {
    fontSize: typography.largeHeading,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: typography.body,
    lineHeight: 26,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  emptyIcon: {
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    fontSize: typography.heading,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyText: {
    fontSize: typography.body,
    lineHeight: 27,
    textAlign: 'center',
  },
  emptyButton: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
  listContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xxl,
    gap: spacing.xl,
  },
  section: {
    gap: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.subheading,
    fontWeight: '700',
  },
  card: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  badge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  confirmation: {
    fontSize: typography.meta,
    fontWeight: '700',
  },
  cardMain: {
    gap: 2,
  },
  cardDate: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
  },
  cardMeta: {
    fontSize: typography.body,
    lineHeight: 25,
  },
  divider: {
    height: 1,
  },
  orderBlock: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.lg,
  },
  orderLabel: {
    fontSize: typography.meta,
    fontWeight: '600',
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  orderItemName: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 23,
  },
  orderItemPrice: {
    fontSize: typography.meta,
    lineHeight: 23,
    fontWeight: '600',
  },
  orderTotalLabel: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  orderTotalValue: {
    fontSize: typography.button,
    fontWeight: '800',
  },
  noPreOrderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  noPreOrder: {
    fontSize: typography.meta,
    lineHeight: 23,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  modalIcon: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  modalTitle: {
    fontSize: typography.heading,
    fontWeight: '800',
    textAlign: 'center',
  },
  modalText: {
    fontSize: typography.body,
    lineHeight: 27,
    textAlign: 'center',
  },
  modalActions: {
    alignSelf: 'stretch',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
});
