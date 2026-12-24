import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/app-button';
import { ScreenHeader } from '@/components/screen-header';
import { Stepper } from '@/components/stepper';
import { radius, spacing, touchTarget, typography } from '@/constants/theme';
import { useBookingDraft } from '@/context/booking-draft-context';
import { useTheme } from '@/context/theme-context';
import { MENU_ITEMS } from '@/data/menu';
import {
  createBookingAndPreOrder,
  isPreOrderAllowed,
  nextConfirmationNumber,
  startCookingTime,
  subtotal,
  total,
} from '@/services/booking-service';
import { acknowledge, sendPreOrder } from '@/services/kitchen';
import {
  loadBookings,
  loadNextConfirmationNumber,
  saveBookings,
  saveNextConfirmationNumber,
} from '@/services/storage';
import { formatBookingDate } from '@/utils/date';
import { formatGuests, formatPrice } from '@/utils/format';

const MAX_QUANTITY = 20;

export default function PreOrderScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const {
    draft,
    setItemQuantity,
    updateCustomer,
    setNotes,
  } = useBookingDraft();

  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/menu');
    }
  }

  if (draft === null) {
    return (
      <SafeAreaView
        style={[styles.screen, { backgroundColor: colors.background }]}
        edges={['top', 'left', 'right', 'bottom']}
      >
        <ScreenHeader title="Pre-order" onBack={handleBack} />
        <View style={styles.emptyState}>
          <Ionicons
            name="receipt-outline"
            size={56}
            color={colors.textMuted}
          />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            No booking draft yet
          </Text>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            Book a table first, then come back to add dishes to your pre-order.
          </Text>
          <AppButton
            label="Book a table"
            icon="calendar-outline"
            onPress={() => router.replace('/book-table')}
            style={styles.emptyButton}
          />
        </View>
      </SafeAreaView>
    );
  }

  const preOrderAllowed = isPreOrderAllowed(draft.date, draft.time);
  const items = draft.items;
  const hasItems = items.length > 0;
  const subtotalValue = subtotal(items);
  const totalValue = total(items);
  const kitchenStart = startCookingTime(draft.time, items);

  function validateDetails(): boolean {
    if (draft === null) {
      return false;
    }

    const trimmedName = draft.customer.name.trim();
    const phoneDigits = draft.customer.phone.replace(/\D/g, '');
    const nextNameError =
      trimmedName === '' ? 'Please enter your name.' : null;
    const nextPhoneError =
      phoneDigits.length < 9
        ? 'Please enter a phone number with at least 9 digits.'
        : null;

    setNameError(nextNameError);
    setPhoneError(nextPhoneError);

    return nextNameError === null && nextPhoneError === null;
  }

  async function submitBooking(includePreOrder: boolean) {
    if (draft === null || submitting) {
      return;
    }

    if (!validateDetails()) {
      return;
    }

    setSubmitting(true);

    try {
      // Pre-orders are only sent when they are allowed for this slot and there
      // is at least one dish.
      const shouldOrder =
        includePreOrder &&
        draft.items.length > 0 &&
        isPreOrderAllowed(draft.date, draft.time);
      const nextNumber = await loadNextConfirmationNumber();
      const booking = createBookingAndPreOrder({
        confirmationNumber: nextConfirmationNumber(nextNumber),
        date: draft.date,
        time: draft.time,
        guests: draft.guests,
        tableId: draft.tableId,
        customer: draft.customer,
        items: shouldOrder ? draft.items : [],
        notes: shouldOrder ? draft.notes : '',
      });

      const existingBookings = await loadBookings();
      await saveBookings([...existingBookings, booking]);
      await saveNextConfirmationNumber(nextNumber + 1);

      // Mock kitchen call: only a booking with a pre-order sends a ticket.
      if (booking.preOrder !== undefined) {
        await sendPreOrder(booking.preOrder);
        await acknowledge();
      }

      router.replace({
        pathname: '/booking-confirmed/[id]',
        params: { id: booking.id },
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <ScreenHeader title="Pre-order" onBack={handleBack} />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <View
              style={[
                styles.summaryCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View
                style={[
                  styles.summaryIcon,
                  { backgroundColor: colors.background },
                ]}
              >
                <Ionicons
                  name="calendar-outline"
                  size={22}
                  color={colors.accent}
                />
              </View>
              <View style={styles.summaryTextWrap}>
                <Text style={[styles.summaryMain, { color: colors.text }]}>
                  {formatBookingDate(draft.date)} · {draft.time} ·{' '}
                  {formatGuests(draft.guests)}
                </Text>
                <Text style={[styles.summarySub, { color: colors.textMuted }]}>
                  Table #{draft.tableNumber}
                </Text>
              </View>
            </View>

            {!preOrderAllowed ? (
              <View
                style={[
                  styles.warningCard,
                  { backgroundColor: colors.surface, borderColor: colors.danger },
                ]}
              >
                <Ionicons
                  name="alert-circle-outline"
                  size={24}
                  color={colors.danger}
                />
                <View style={styles.warningTextWrap}>
                  <Text style={[styles.warningTitle, { color: colors.danger }]}>
                    Pre-orders are closed for this booking
                  </Text>
                  <Text style={[styles.warningText, { color: colors.text }]}>
                    Pre-orders must be placed at least 2 hours before your table
                    time. You can still book the table and order when you
                    arrive.
                  </Text>
                </View>
              </View>
            ) : null}

            {preOrderAllowed ? (
              <View style={styles.group}>
                <Text style={[styles.groupTitle, { color: colors.text }]}>
                  Your pre-order
                </Text>

                {hasItems ? (
                  items.map((orderItem) => {
                    const menuItem = MENU_ITEMS.find(
                      (entry) => entry.id === orderItem.menuItemId,
                    );

                    if (menuItem === undefined) {
                      return null;
                    }

                    return (
                      <View
                        key={orderItem.id}
                        style={[
                          styles.itemCard,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <View style={styles.itemTopRow}>
                          <Text
                            style={[styles.itemName, { color: colors.text }]}
                          >
                            {menuItem.name}
                          </Text>
                          <Text
                            style={[styles.itemTotal, { color: colors.accent }]}
                          >
                            {formatPrice(menuItem.price * orderItem.quantity)}
                          </Text>
                        </View>

                        <View style={styles.itemBottomRow}>
                          <Text
                            style={[
                              styles.itemUnit,
                              { color: colors.textMuted },
                            ]}
                          >
                            {formatPrice(menuItem.price)} each
                          </Text>
                          <Stepper
                            value={orderItem.quantity}
                            itemName={menuItem.name}
                            onDecrease={() =>
                              setItemQuantity(
                                menuItem.id,
                                orderItem.quantity - 1,
                              )
                            }
                            onIncrease={() =>
                              setItemQuantity(
                                menuItem.id,
                                orderItem.quantity + 1,
                              )
                            }
                            increaseDisabled={
                              orderItem.quantity >= MAX_QUANTITY
                            }
                          />
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <View
                    style={[
                      styles.emptyCart,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name="bag-outline"
                      size={28}
                      color={colors.textMuted}
                    />
                    <Text
                      style={[styles.emptyCartTitle, { color: colors.text }]}
                    >
                      No dishes added yet
                    </Text>
                    <Text
                      style={[
                        styles.emptyCartText,
                        { color: colors.textMuted },
                      ]}
                    >
                      Add dishes from the menu, or confirm now to book just your
                      table.
                    </Text>
                  </View>
                )}

                <AppButton
                  label="+ Add more dishes"
                  variant="secondary"
                  onPress={() => router.replace('/menu')}
                />
              </View>
            ) : null}

            {preOrderAllowed && hasItems ? (
              <View
                style={[
                  styles.timingCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.timingItem}>
                  <Ionicons
                    name="restaurant-outline"
                    size={22}
                    color={colors.accent}
                  />
                  <Text
                    style={[styles.timingLabel, { color: colors.textMuted }]}
                  >
                    Ready by
                  </Text>
                  <Text style={[styles.timingValue, { color: colors.text }]}>
                    {draft.time}
                  </Text>
                </View>

                <View
                  style={[
                    styles.timingDivider,
                    { backgroundColor: colors.border },
                  ]}
                />

                <View style={styles.timingItem}>
                  <Ionicons
                    name="flame-outline"
                    size={22}
                    color={colors.accent}
                  />
                  <Text
                    style={[styles.timingLabel, { color: colors.textMuted }]}
                  >
                    Kitchen starts
                  </Text>
                  <Text style={[styles.timingValue, { color: colors.text }]}>
                    {kitchenStart}
                  </Text>
                </View>
              </View>
            ) : null}

            {preOrderAllowed && hasItems ? (
              <>
                <View
                  style={[
                    styles.totalsCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.totalRow}>
                    <Text
                      style={[styles.subtotalLabel, { color: colors.textMuted }]}
                    >
                      Subtotal
                    </Text>
                    <Text style={[styles.subtotalValue, { color: colors.text }]}>
                      {formatPrice(subtotalValue)}
                    </Text>
                  </View>
                  <View
                    style={[styles.divider, { backgroundColor: colors.border }]}
                  />
                  <View style={styles.totalRow}>
                    <Text style={[styles.totalLabel, { color: colors.text }]}>
                      Total
                    </Text>
                    <Text style={[styles.totalValue, { color: colors.accent }]}>
                      {formatPrice(totalValue)}
                    </Text>
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.text }]}>
                    Notes for the kitchen (optional)
                  </Text>
                  <TextInput
                    value={draft.notes}
                    onChangeText={setNotes}
                    placeholder="e.g. less salt, no raisins"
                    placeholderTextColor={colors.textMuted}
                    editable={!submitting}
                    maxLength={140}
                    returnKeyType="done"
                    accessibilityLabel="Notes for the kitchen"
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
              </>
            ) : null}

            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: colors.text }]}>
                Your details
              </Text>

              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.text }]}>Name</Text>
                <TextInput
                  value={draft.customer.name}
                  onChangeText={(value) => {
                    updateCustomer('name', value);
                    if (nameError !== null) {
                      setNameError(null);
                    }
                  }}
                  placeholder="Your full name"
                  placeholderTextColor={colors.textMuted}
                  editable={!submitting}
                  autoComplete="name"
                  textContentType="name"
                  accessibilityLabel="Name"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surface,
                      borderColor:
                        nameError !== null ? colors.danger : colors.border,
                      color: colors.text,
                    },
                  ]}
                />
                {nameError !== null ? (
                  <Text style={[styles.errorText, { color: colors.danger }]}>
                    {nameError}
                  </Text>
                ) : null}
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.text }]}>
                  Phone
                </Text>
                <TextInput
                  value={draft.customer.phone}
                  onChangeText={(value) => {
                    updateCustomer('phone', value);
                    if (phoneError !== null) {
                      setPhoneError(null);
                    }
                  }}
                  placeholder="+998 90 123 45 67"
                  placeholderTextColor={colors.textMuted}
                  editable={!submitting}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  accessibilityLabel="Phone number"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surface,
                      borderColor:
                        phoneError !== null ? colors.danger : colors.border,
                      color: colors.text,
                    },
                  ]}
                />
                {phoneError !== null ? (
                  <Text style={[styles.errorText, { color: colors.danger }]}>
                    {phoneError}
                  </Text>
                ) : (
                  <Text style={[styles.helperText, { color: colors.textMuted }]}>
                    At least 9 digits. Spaces and +998 are fine.
                  </Text>
                )}
              </View>
            </View>

            <View style={styles.actions}>
              {preOrderAllowed ? (
                <>
                  <AppButton
                    label="Confirm booking"
                    icon="checkmark-circle-outline"
                    onPress={() => submitBooking(true)}
                    loading={submitting}
                  />

                  {hasItems ? (
                    <AppButton
                      label="Skip pre-order"
                      variant="secondary"
                      onPress={() => submitBooking(false)}
                      disabled={submitting}
                    />
                  ) : (
                    <Text
                      style={[styles.noItemsHint, { color: colors.textMuted }]}
                    >
                      No dishes added yet — confirming now books just your
                      table (no pre-order).
                    </Text>
                  )}
                </>
              ) : (
                <AppButton
                  label="Skip pre-order"
                  icon="calendar-outline"
                  onPress={() => submitBooking(false)}
                  loading={submitting}
                />
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingBottom: spacing.xxl,
  },
  content: {
    width: '100%',
    maxWidth: 560,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.xl,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  summaryIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  summaryTextWrap: {
    flex: 1,
    gap: 2,
  },
  summaryMain: {
    fontSize: typography.body,
    lineHeight: 26,
    fontWeight: '700',
  },
  summarySub: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  warningCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  warningTextWrap: {
    flex: 1,
    gap: 4,
  },
  warningTitle: {
    fontSize: typography.body,
    lineHeight: 25,
    fontWeight: '700',
  },
  warningText: {
    fontSize: typography.meta,
    lineHeight: 23,
  },
  group: {
    gap: spacing.md,
  },
  groupTitle: {
    fontSize: typography.subheading,
    fontWeight: '700',
  },
  itemCard: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemName: {
    flex: 1,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
  },
  itemTotal: {
    fontSize: typography.body,
    lineHeight: 26,
    fontWeight: '800',
  },
  itemBottomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemUnit: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  emptyCart: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  emptyCartTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  emptyCartText: {
    fontSize: typography.meta,
    lineHeight: 23,
    textAlign: 'center',
  },
  timingCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  timingItem: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
  },
  timingLabel: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  timingValue: {
    fontSize: 26,
    fontWeight: '800',
  },
  timingDivider: {
    width: 1,
    marginVertical: spacing.sm,
  },
  totalsCard: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  subtotalLabel: {
    fontSize: typography.meta,
  },
  subtotalValue: {
    fontSize: typography.meta,
    fontWeight: '700',
  },
  divider: {
    height: 1,
  },
  totalLabel: {
    fontSize: typography.button,
    fontWeight: '700',
  },
  totalValue: {
    fontSize: typography.heading,
    fontWeight: '800',
  },
  field: {
    gap: spacing.sm,
  },
  label: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  input: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: typography.body,
  },
  errorText: {
    fontSize: typography.meta,
    lineHeight: 22,
    fontWeight: '600',
  },
  helperText: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  actions: {
    gap: spacing.md,
  },
  noItemsHint: {
    fontSize: typography.meta,
    lineHeight: 23,
    textAlign: 'center',
  },
  emptyState: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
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
});
