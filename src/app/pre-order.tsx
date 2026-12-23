import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useBookings } from '@/context/BookingsContext';
import { getMenuItemById, MENU_ITEMS } from '@/data/menu';
import {
  computeKitchenStartTime,
  computeOrderItemSubtotal,
  computePreOrderTotal,
  formatUZS,
} from '@/models/helpers';
import { OrderItem } from '@/models/types';
import { createBooking } from '@/services/bookingService';

export default function PreOrderScreen() {
  const router = useRouter();
  const { addBooking } = useBookings();

  const params = useLocalSearchParams<{
    customerName?: string;
    customerPhone?: string;
    date?: string;
    time?: string;
    guests?: string;
    tableNumber?: string;
    tableSeats?: string;
    preselectDishId?: string;
  }>();

  const customerName = params.customerName ?? 'Guest';
  const customerPhone = params.customerPhone ?? '';
  const date = params.date ?? 'Fri, Dec 25';
  const time = params.time ?? '19:00';
  const guests = Number(params.guests ?? '4');
  const tableNumber = Number(params.tableNumber ?? '4');
  const tableSeats = Number(params.tableSeats ?? '4');

  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    if (params.preselectDishId && getMenuItemById(params.preselectDishId)) {
      return { [params.preselectDishId]: 1 };
    }
    return {};
  });
  const [notes, setNotes] = useState('');

  const updateQuantity = (dishId: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[dishId] ?? 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[dishId];
        return copy;
      }
      return { ...prev, [dishId]: next };
    });
  };

  const selectedItems: OrderItem[] = Object.entries(quantities)
    .filter(([, qty]) => qty > 0)
    .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));

  const totalCount = selectedItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalUZS = computePreOrderTotal(selectedItems, getMenuItemById);
  const kitchenStartTime =
    selectedItems.length > 0
      ? computeKitchenStartTime(time, selectedItems, getMenuItemById)
      : null;

  const handleConfirm = () => {
    const booking = createBooking({
      customer: { name: customerName, phone: customerPhone },
      table: { number: tableNumber, seats: tableSeats },
      date,
      time,
      guests,
      preOrderItems: selectedItems,
      notes,
    });
    addBooking(booking);

    router.replace({
      pathname: '/booking-confirmed',
      params: { bookingId: booking.id },
    });
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.stepRow}>
        <Text style={styles.stepBadge}>Step 2 of 2</Text>
        <Text style={styles.stepLabel}>Choose dishes for your table</Text>
      </View>

      <View style={styles.slotBanner}>
        <Text style={styles.slotTitle}>
          {date} • {time} • {guests} {guests === 1 ? 'guest' : 'guests'} • Table #
          {tableNumber}
        </Text>
        <Text style={styles.slotNotice}>
          Chef Malika requires pre-orders at least 2 hours before arrival so
          plov and slow-cooked mains are ready on time.
        </Text>
      </View>

      <View style={styles.dishList}>
        {MENU_ITEMS.map((dish) => {
          const qty = quantities[dish.id] ?? 0;
          const isSelected = qty > 0;
          return (
            <View
              key={dish.id}
              style={[styles.dishCard, isSelected && styles.dishCardSelected]}
            >
              <Image
                source={dish.image}
                style={styles.thumb}
                resizeMode="cover"
              />
              <View style={styles.dishInfo}>
                <Text style={styles.dishName}>{dish.name}</Text>
                <Text style={styles.dishPrice}>{formatUZS(dish.priceUZS)}</Text>
                <Text style={styles.dishPrep}>
                  ⏱ {dish.prepTimeMinutes} min prep
                </Text>
              </View>

              <View style={styles.qtyControls}>
                <Pressable
                  onPress={() => updateQuantity(dish.id, -1)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove one ${dish.name}`}
                  style={[
                    styles.qtyButton,
                    qty === 0 && styles.qtyButtonDisabled,
                  ]}
                >
                  <Text style={styles.qtySymbol}>−</Text>
                </Pressable>
                <Text style={styles.qtyValue}>{qty}</Text>
                <Pressable
                  onPress={() => updateQuantity(dish.id, 1)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add one ${dish.name}`}
                  style={styles.qtyButton}
                >
                  <Text style={styles.qtySymbol}>+</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.notesCard}>
        <Text style={styles.notesLabel}>Kitchen Notes (optional)</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="e.g. Less oil on plov, extra herbs on the side"
          placeholderTextColor={Colors.textMuted}
          style={styles.notesInput}
        />
      </View>

      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>
          Pre-order Summary ({totalCount}{' '}
          {totalCount === 1 ? 'dish' : 'dishes'})
        </Text>

        {selectedItems.length === 0 ? (
          <Text style={styles.emptySummary}>
            No dishes selected yet. Tap + next to any dish above, or confirm
            your table without a pre-order.
          </Text>
        ) : (
          <View style={styles.summaryLines}>
            {selectedItems.map((item) => {
              const dish = getMenuItemById(item.menuItemId);
              if (!dish) return null;
              const subtotal = computeOrderItemSubtotal(item, getMenuItemById);
              return (
                <View key={item.menuItemId} style={styles.summaryRow}>
                  <Text style={styles.summaryDish}>
                    {item.quantity}× {dish.name}
                  </Text>
                  <Text style={styles.summarySub}>{formatUZS(subtotal)}</Text>
                </View>
              );
            })}

            <View style={styles.divider} />

            <View style={styles.summaryRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{formatUZS(totalUZS)}</Text>
            </View>

            {kitchenStartTime && (
              <View style={styles.kitchenPill}>
                <Text style={styles.kitchenText}>
                  🍳 Kitchen starts cooking at {kitchenStartTime} (ready for{' '}
                  {time})
                </Text>
              </View>
            )}
          </View>
        )}
      </View>

      <PrimaryButton
        title={
          selectedItems.length > 0
            ? 'Confirm booking & pre-order'
            : 'Confirm table without pre-order'
        }
        variant="primary"
        onPress={handleConfirm}
      />
    </ScrollView>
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
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBadge: {
    backgroundColor: Colors.primary,
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  stepLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textMuted,
  },
  slotBanner: {
    backgroundColor: Colors.accentSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderLeftWidth: 4,
    borderLeftColor: Colors.accent,
    gap: 4,
  },
  slotTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text,
  },
  slotNotice: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textMuted,
  },
  dishList: {
    gap: 12,
  },
  dishCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    padding: 10,
    gap: 12,
  },
  dishCardSelected: {
    borderColor: Colors.primary,
    borderWidth: 2,
    backgroundColor: '#F6FBFD',
  },
  thumb: {
    width: 66,
    height: 66,
    borderRadius: Radius.sm,
  },
  dishInfo: {
    flex: 1,
    gap: 2,
  },
  dishName: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  dishPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.accent,
  },
  dishPrep: {
    fontSize: 13,
    color: Colors.textMuted,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qtyButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyButtonDisabled: {
    opacity: 0.35,
  },
  qtySymbol: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primary,
  },
  qtyValue: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text,
  },
  notesCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    gap: 6,
  },
  notesLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textMuted,
  },
  notesInput: {
    minHeight: 46,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.background,
  },
  summaryCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    padding: Spacing.lg,
    gap: 10,
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.primary,
  },
  emptySummary: {
    fontSize: 15,
    lineHeight: 22,
    color: Colors.textMuted,
  },
  summaryLines: {
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  summaryDish: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
    flex: 1,
  },
  summarySub: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 4,
  },
  totalLabel: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.accent,
  },
  kitchenPill: {
    marginTop: 4,
    backgroundColor: Colors.successSoft,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  kitchenText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.success,
  },
});
