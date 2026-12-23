import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Accessibility, Colors, Radius, Spacing } from '@/constants/theme';
import { useBookings } from '@/context/BookingsContext';
import { BOOKING_DATES, BOOKING_TIMES } from '@/data/tables';
import {
  createBooking,
  findFreeTable,
  suggestAlternativeTimes,
} from '@/services/bookingService';

export default function BookTableScreen() {
  const router = useRouter();
  const { preselectDishId } = useLocalSearchParams<{
    preselectDishId?: string;
  }>();
  const { bookings, addBooking } = useBookings();

  const [customerName, setCustomerName] = useState('Alisher Karimov');
  const [customerPhone, setCustomerPhone] = useState('+998 90 123 45 67');
  const [selectedDate, setSelectedDate] = useState(BOOKING_DATES[1]); // Fri, Dec 25
  const [selectedTime, setSelectedTime] = useState('19:00');
  const [guests, setGuests] = useState(4);
  const [errorMessage, setErrorMessage] = useState('');

  const availableTable = findFreeTable(
    selectedDate,
    selectedTime,
    guests,
    bookings
  );
  const alternativeTimes = availableTable
    ? []
    : suggestAlternativeTimes(selectedDate, selectedTime, guests, bookings);

  const validateGuestInfo = (): boolean => {
    if (!customerName.trim()) {
      setErrorMessage('Please enter your name so we can hold the table.');
      return false;
    }
    if (!customerPhone.trim()) {
      setErrorMessage('Please enter your phone number for confirmation.');
      return false;
    }
    setErrorMessage('');
    return true;
  };

  const handleContinueToPreOrder = () => {
    if (!availableTable || !validateGuestInfo()) return;

    router.push({
      pathname: '/pre-order',
      params: {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        date: selectedDate,
        time: selectedTime,
        guests: String(guests),
        tableNumber: String(availableTable.number),
        tableSeats: String(availableTable.seats),
        ...(preselectDishId ? { preselectDishId } : {}),
      },
    });
  };

  const handleConfirmWithoutPreOrder = () => {
    if (!availableTable || !validateGuestInfo()) return;

    const booking = createBooking({
      customer: { name: customerName, phone: customerPhone },
      table: availableTable,
      date: selectedDate,
      time: selectedTime,
      guests,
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
        <Text style={styles.stepBadge}>Step 1 of 2</Text>
        <Text style={styles.stepLabel}>Choose table &amp; time</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Your Contact Details</Text>
        <View style={styles.inputGroup}>
          <Text style={styles.fieldLabel}>Full Name</Text>
          <TextInput
            value={customerName}
            onChangeText={(text) => {
              setCustomerName(text);
              if (errorMessage) setErrorMessage('');
            }}
            placeholder="e.g. Alisher Karimov"
            placeholderTextColor={Colors.textMuted}
            style={styles.input}
          />
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.fieldLabel}>Phone Number</Text>
          <TextInput
            value={customerPhone}
            onChangeText={(text) => {
              setCustomerPhone(text);
              if (errorMessage) setErrorMessage('');
            }}
            placeholder="+998 90 123 45 67"
            placeholderTextColor={Colors.textMuted}
            keyboardType="phone-pad"
            style={styles.input}
          />
        </View>
        {errorMessage ? (
          <Text style={styles.errorText}>{errorMessage}</Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Choose Date</Text>
        <View style={styles.chipGrid}>
          {BOOKING_DATES.map((date) => {
            const active = date === selectedDate;
            return (
              <Pressable
                key={date}
                onPress={() => setSelectedDate(date)}
                accessibilityRole="button"
                style={[styles.choiceChip, active && styles.choiceChipActive]}
              >
                <Text
                  style={[
                    styles.choiceChipText,
                    active && styles.choiceChipTextActive,
                  ]}
                >
                  {date}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, styles.spacedHeading]}>
          Choose Time
        </Text>
        <View style={styles.chipGrid}>
          {BOOKING_TIMES.map((time) => {
            const active = time === selectedTime;
            const slotFree =
              findFreeTable(selectedDate, time, guests, bookings) !== null;
            return (
              <Pressable
                key={time}
                onPress={() => setSelectedTime(time)}
                accessibilityRole="button"
                style={[
                  styles.timeChip,
                  active && styles.choiceChipActive,
                  !slotFree && !active && styles.timeChipBusy,
                ]}
              >
                <Text
                  style={[
                    styles.choiceChipText,
                    active && styles.choiceChipTextActive,
                  ]}
                >
                  {time}
                </Text>
                {!slotFree && (
                  <Text
                    style={[
                      styles.fullTag,
                      active && styles.fullTagActive,
                    ]}
                  >
                    Full
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, styles.spacedHeading]}>
          Number of Guests
        </Text>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => setGuests((g) => Math.max(1, g - 1))}
            accessibilityRole="button"
            accessibilityLabel="Decrease guests"
            style={[styles.stepperButton, guests <= 1 && styles.stepperDisabled]}
          >
            <Text style={styles.stepperSymbol}>−</Text>
          </Pressable>
          <View style={styles.stepperValueBox}>
            <Text style={styles.stepperValue}>
              {guests} {guests === 1 ? 'guest' : 'guests'}
            </Text>
          </View>
          <Pressable
            onPress={() => setGuests((g) => Math.min(8, g + 1))}
            accessibilityRole="button"
            accessibilityLabel="Increase guests"
            style={[styles.stepperButton, guests >= 8 && styles.stepperDisabled]}
          >
            <Text style={styles.stepperSymbol}>+</Text>
          </Pressable>
        </View>
      </View>

      {/* Availability Status Banner — matches alt [table found] / [no free table] */}
      {availableTable ? (
        <View style={styles.availableBanner}>
          <Text style={styles.availableTitle}>
            ✓ Table #{availableTable.number} ({availableTable.seats} seats) is
            available!
          </Text>
          <Text style={styles.availableSub}>
            {selectedDate} at {selectedTime} for {guests}{' '}
            {guests === 1 ? 'guest' : 'guests'}
          </Text>
        </View>
      ) : (
        <View style={styles.fullBanner}>
          <Text style={styles.fullTitle}>
            No table free for {guests} guests at {selectedTime}
          </Text>
          <Text style={styles.fullSub}>
            Every suitable table is taken at this busy time. Tap a free
            alternative time on {selectedDate}:
          </Text>
          <View style={styles.altRow}>
            {alternativeTimes.map((altTime) => (
              <Pressable
                key={altTime}
                onPress={() => setSelectedTime(altTime)}
                accessibilityRole="button"
                style={styles.altChip}
              >
                <Text style={styles.altChipText}>Try {altTime}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <View style={styles.actions}>
        <PrimaryButton
          title="Next: Pre-order dishes"
          variant="primary"
          disabled={!availableTable}
          onPress={handleContinueToPreOrder}
        />
        <PrimaryButton
          title="Confirm without pre-order"
          variant="secondary"
          disabled={!availableTable}
          onPress={handleConfirmWithoutPreOrder}
        />
      </View>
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
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text,
    marginBottom: 10,
  },
  spacedHeading: {
    marginTop: 20,
  },
  inputGroup: {
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textMuted,
    marginBottom: 6,
  },
  input: {
    minHeight: 50,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    fontSize: 16,
    color: Colors.text,
    backgroundColor: Colors.background,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  choiceChip: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: Radius.sm,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChip: {
    minHeight: 52,
    minWidth: 84,
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipBusy: {
    borderColor: Colors.warning,
    backgroundColor: Colors.warningSoft,
  },
  choiceChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  choiceChipText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  choiceChipTextActive: {
    color: '#FFFFFF',
  },
  fullTag: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.warning,
  },
  fullTagActive: {
    color: '#FDE68A',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepperButton: {
    width: 60,
    height: Accessibility.minButtonHeight,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperDisabled: {
    opacity: 0.4,
  },
  stepperSymbol: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.primary,
  },
  stepperValueBox: {
    flex: 1,
    height: Accessibility.minButtonHeight,
    borderRadius: Radius.sm,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    fontSize: 19,
    fontWeight: '800',
    color: Colors.text,
  },
  availableBanner: {
    backgroundColor: Colors.successSoft,
    borderColor: Colors.success,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  availableTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.success,
  },
  availableSub: {
    fontSize: 15,
    color: Colors.text,
    fontWeight: '600',
  },
  fullBanner: {
    backgroundColor: Colors.warningSoft,
    borderColor: Colors.warning,
    borderWidth: 1.5,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 8,
  },
  fullTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.warning,
  },
  fullSub: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.text,
  },
  altRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  altChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  altChipText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  actions: {
    gap: 12,
  },
});
