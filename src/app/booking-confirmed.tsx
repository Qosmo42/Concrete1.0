import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useBookings } from '@/context/BookingsContext';
import { getMenuItemById } from '@/data/menu';
import { computeOrderItemSubtotal, formatUZS } from '@/models/helpers';

export default function BookingConfirmedScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const { getBookingById } = useBookings();
  const router = useRouter();

  const booking = bookingId ? getBookingById(bookingId) : undefined;

  if (!booking) {
    return (
      <View style={styles.missing}>
        <Text style={styles.missingTitle}>Booking not found</Text>
        <PrimaryButton
          title="Back to Home"
          onPress={() => router.replace('/(tabs)')}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.heroCard}>
        <View style={styles.checkCircle}>
          <Text style={styles.checkMark}>✓</Text>
        </View>
        <Text style={styles.title}>Table Booked!</Text>
        <Text style={styles.subtitle}>
          We look forward to welcoming you at Silk Road Kitchen.
        </Text>
        <View style={styles.refBadge}>
          <Text style={styles.refText}>Ref #{booking.confirmationNumber}</Text>
        </View>
      </View>

      <View style={styles.detailsCard}>
        <Text style={styles.cardHeading}>Reservation Details</Text>
        <DetailRow label="Guest" value={booking.customer.name} />
        <DetailRow label="Phone" value={booking.customer.phone} />
        <DetailRow
          label="Date & Time"
          value={`${booking.date}, ${booking.time}`}
        />
        <DetailRow
          label="Guests & Table"
          value={`${booking.guests} ${
            booking.guests === 1 ? 'guest' : 'guests'
          } • Table #${booking.tableNumber} (${booking.tableSeats} seats)`}
        />
        <DetailRow label="Status" value="Confirmed" highlight />
      </View>

      {booking.preOrder && (
        <View style={styles.detailsCard}>
          <Text style={styles.cardHeading}>Kitchen Pre-order Ticket</Text>
          {booking.preOrder.items.map((item) => {
            const dish = getMenuItemById(item.menuItemId);
            if (!dish) return null;
            const sub = computeOrderItemSubtotal(item, getMenuItemById);
            return (
              <DetailRow
                key={item.menuItemId}
                label={`${item.quantity}× ${dish.name}`}
                value={formatUZS(sub)}
              />
            );
          })}
          {booking.preOrder.notes ? (
            <DetailRow label="Kitchen Notes" value={booking.preOrder.notes} />
          ) : null}
          <View style={styles.divider} />
          <DetailRow
            label="Total"
            value={formatUZS(booking.preOrder.totalUZS)}
            accent
          />
          <View style={styles.kitchenBox}>
            <Text style={styles.kitchenText}>
              🍳 Sent to Chef Malika — kitchen starts cooking at{' '}
              {booking.preOrder.kitchenStartTime} so dishes are ready at{' '}
              {booking.time}.
            </Text>
          </View>
        </View>
      )}

      <View style={styles.actions}>
        <PrimaryButton
          title="View My Bookings"
          variant="primary"
          onPress={() => router.replace('/(tabs)/bookings')}
        />
        <PrimaryButton
          title="Back to Home"
          variant="secondary"
          onPress={() => router.replace('/(tabs)')}
        />
      </View>
    </ScrollView>
  );
}

function DetailRow({
  label,
  value,
  highlight = false,
  accent = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  accent?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        style={[
          styles.rowValue,
          highlight && styles.rowHighlight,
          accent && styles.rowAccent,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    gap: Spacing.md,
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  checkCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.successSoft,
    borderWidth: 2,
    borderColor: Colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: {
    fontSize: 36,
    fontWeight: '800',
    color: Colors.success,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 15,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  refBadge: {
    marginTop: 6,
    backgroundColor: Colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  refText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  detailsCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: 10,
  },
  cardHeading: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.primary,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  rowLabel: {
    fontSize: 15,
    color: Colors.textMuted,
    fontWeight: '600',
    flex: 1,
  },
  rowValue: {
    fontSize: 15,
    color: Colors.text,
    fontWeight: '700',
    flex: 1.2,
    textAlign: 'right',
  },
  rowHighlight: {
    color: Colors.success,
  },
  rowAccent: {
    color: Colors.accent,
    fontSize: 18,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 4,
  },
  kitchenBox: {
    marginTop: 4,
    backgroundColor: Colors.successSoft,
    borderRadius: Radius.sm,
    padding: 12,
  },
  kitchenText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: Colors.success,
  },
  actions: {
    gap: 12,
  },
  missing: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  missingTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.text,
  },
});
