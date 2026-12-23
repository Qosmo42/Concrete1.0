import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useBookings } from '@/context/BookingsContext';
import { getMenuItemById } from '@/data/menu';
import { formatUZS } from '@/models/helpers';
import { Booking, BookingStatus } from '@/models/types';

function formatStatusLabel(status: BookingStatus): string {
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'requested') return 'Requested';
  return 'Cancelled';
}

export default function MyBookingsScreen() {
  const router = useRouter();
  const { bookings, isLoaded, cancelBooking } = useBookings();
  const [confirmingCancelId, setConfirmingCancelId] = useState<string | null>(
    null
  );

  if (!isLoaded) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptySubtitle}>Loading your bookings...</Text>
      </View>
    );
  }

  if (bookings.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>📅</Text>
          <Text style={styles.emptyTitle}>No Bookings Yet</Text>
          <Text style={styles.emptySubtitle}>
            Reserve a table and pre-order your favorite Uzbek dishes so dinner
            is ready the moment you arrive.
          </Text>
          <View style={styles.emptyButtonWrap}>
            <PrimaryButton
              title="Book a table"
              variant="primary"
              onPress={() => router.push('/book')}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.helperText}>
        Your reservations are saved on this device. Cancel anytime if your plans
        change so another family can use the table.
      </Text>

      {bookings.map((booking) => (
        <BookingCard
          key={booking.id}
          booking={booking}
          isConfirmingCancel={confirmingCancelId === booking.id}
          onRequestCancel={() => setConfirmingCancelId(booking.id)}
          onKeepBooking={() => setConfirmingCancelId(null)}
          onConfirmCancel={() => {
            cancelBooking(booking.id);
            setConfirmingCancelId(null);
          }}
        />
      ))}

      <View style={styles.bottomAction}>
        <PrimaryButton
          title="+ Book another table"
          variant="primary"
          onPress={() => router.push('/book')}
        />
      </View>
    </ScrollView>
  );
}

function BookingCard({
  booking,
  isConfirmingCancel,
  onRequestCancel,
  onKeepBooking,
  onConfirmCancel,
}: {
  booking: Booking;
  isConfirmingCancel: boolean;
  onRequestCancel: () => void;
  onKeepBooking: () => void;
  onConfirmCancel: () => void;
}) {
  const isCancelled = booking.status === 'cancelled';

  return (
    <View style={[styles.card, isCancelled && styles.cardCancelled]}>
      <View style={styles.cardHeader}>
        <View style={styles.headerLeft}>
          <Text style={[styles.dateText, isCancelled && styles.mutedText]}>
            {booking.date} • {booking.time}
          </Text>
          <Text style={styles.refText}>Ref #{booking.confirmationNumber}</Text>
        </View>
        <View
          style={[
            styles.statusBadge,
            booking.status === 'confirmed' && styles.statusConfirmed,
            booking.status === 'requested' && styles.statusRequested,
            booking.status === 'cancelled' && styles.statusCancelled,
          ]}
        >
          <Text
            style={[
              styles.statusText,
              booking.status === 'confirmed' && styles.statusConfirmedText,
              booking.status === 'requested' && styles.statusRequestedText,
              booking.status === 'cancelled' && styles.statusCancelledText,
            ]}
          >
            {formatStatusLabel(booking.status)}
          </Text>
        </View>
      </View>

      <Text style={styles.metaText}>
        {booking.guests} {booking.guests === 1 ? 'guest' : 'guests'} • Table #
        {booking.tableNumber} ({booking.tableSeats} seats)
      </Text>
      <Text style={styles.guestText}>
        Booked by {booking.customer.name} ({booking.customer.phone})
      </Text>

      <View style={styles.divider} />

      {booking.preOrder ? (
        <View style={styles.preOrderBox}>
          <Text style={styles.preOrderHeading}>
            Pre-order (Kitchen starts at {booking.preOrder.kitchenStartTime})
          </Text>
          {booking.preOrder.items.map((item) => {
            const dish = getMenuItemById(item.menuItemId);
            if (!dish) return null;
            return (
              <Text key={item.menuItemId} style={styles.preOrderItem}>
                • {item.quantity}× {dish.name}
              </Text>
            );
          })}
          {booking.preOrder.notes ? (
            <Text style={styles.preOrderNote}>
              Note: {booking.preOrder.notes}
            </Text>
          ) : null}
          <Text style={styles.totalText}>
            Total: {formatUZS(booking.preOrder.totalUZS)}
          </Text>
        </View>
      ) : (
        <Text style={styles.noPreOrder}>
          Table reservation only (no pre-order)
        </Text>
      )}

      {!isCancelled && (
        <View style={styles.cancelArea}>
          {isConfirmingCancel ? (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmPrompt}>
                Cancel this reservation and free Table #{booking.tableNumber}?
              </Text>
              <View style={styles.confirmButtons}>
                <Pressable
                  onPress={onKeepBooking}
                  accessibilityRole="button"
                  style={styles.keepBtn}
                >
                  <Text style={styles.keepBtnText}>Keep booking</Text>
                </Pressable>
                <Pressable
                  onPress={onConfirmCancel}
                  accessibilityRole="button"
                  style={styles.confirmCancelBtn}
                >
                  <Text style={styles.confirmCancelBtnText}>Yes, cancel</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <PrimaryButton
              title="Cancel booking"
              variant="danger"
              onPress={onRequestCancel}
            />
          )}
        </View>
      )}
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
  helperText: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textMuted,
  },
  emptyContainer: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xl,
    alignItems: 'center',
    maxWidth: 460,
    width: '100%',
    gap: 10,
  },
  emptyIcon: {
    fontSize: 44,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.text,
  },
  emptySubtitle: {
    fontSize: 16,
    lineHeight: 24,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  emptyButtonWrap: {
    width: '100%',
    marginTop: 10,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: 6,
  },
  cardCancelled: {
    opacity: 0.72,
    backgroundColor: Colors.surfaceMuted,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
  },
  dateText: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text,
  },
  mutedText: {
    color: Colors.textMuted,
  },
  refText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primary,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.pill,
  },
  statusConfirmed: {
    backgroundColor: Colors.successSoft,
  },
  statusRequested: {
    backgroundColor: Colors.warningSoft,
  },
  statusCancelled: {
    backgroundColor: '#E5E7EB',
  },
  statusText: {
    fontSize: 13,
    fontWeight: '800',
  },
  statusConfirmedText: {
    color: Colors.success,
  },
  statusRequestedText: {
    color: Colors.warning,
  },
  statusCancelledText: {
    color: Colors.textMuted,
  },
  metaText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
    marginTop: 4,
  },
  guestText: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 8,
  },
  preOrderBox: {
    gap: 4,
  },
  preOrderHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.primary,
    marginBottom: 2,
  },
  preOrderItem: {
    fontSize: 15,
    color: Colors.text,
  },
  preOrderNote: {
    fontSize: 14,
    fontStyle: 'italic',
    color: Colors.textMuted,
    marginTop: 2,
  },
  totalText: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.accent,
    marginTop: 6,
  },
  noPreOrder: {
    fontSize: 15,
    color: Colors.textMuted,
  },
  cancelArea: {
    marginTop: 12,
  },
  confirmBox: {
    backgroundColor: Colors.dangerSoft,
    borderColor: Colors.danger,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 10,
  },
  confirmPrompt: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.danger,
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  keepBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  confirmCancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: Radius.sm,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  bottomAction: {
    marginTop: 6,
  },
});
