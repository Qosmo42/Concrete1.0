import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/app-button';
import { ScreenHeader } from '@/components/screen-header';
import { Stepper } from '@/components/stepper';
import {
  DINNER_SLOTS,
  MAX_GUESTS,
  MIN_GUESTS,
} from '@/constants/booking';
import { radius, spacing, touchTarget, typography } from '@/constants/theme';
import { useBookingDraft } from '@/context/booking-draft-context';
import { useTheme } from '@/context/theme-context';
import { MENU_ITEMS } from '@/data/menu';
import { TABLES } from '@/data/tables';
import {
  findFreeTable,
  findNearbySlots,
  isPreOrderAllowed,
  type TimeSuggestion,
} from '@/services/booking-service';
import { loadBookings } from '@/services/storage';
import type { Table } from '@/types/models';
import { formatBookingDate, getUpcomingDates } from '@/utils/date';
import { formatGuests } from '@/utils/format';

export default function BookTableScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { draft, pendingDish, assignTable } = useBookingDraft();

  const [dateOptions] = useState(() => getUpcomingDates());
  const [selectedDate, setSelectedDate] = useState(
    draft?.date ?? dateOptions[0].date,
  );
  const [selectedTime, setSelectedTime] = useState<string | null>(
    draft?.time ?? null,
  );
  const [guests, setGuests] = useState(draft?.guests ?? 2);

  const [dateError, setDateError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [guestsError, setGuestsError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [checking, setChecking] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [foundTable, setFoundTable] = useState<Table | null>(null);
  const [suggestions, setSuggestions] = useState<TimeSuggestion[]>([]);

  const pendingItem =
    pendingDish !== null
      ? MENU_ITEMS.find((item) => item.id === pendingDish.menuItemId)
      : undefined;

  function clearResult() {
    setHasSearched(false);
    setFoundTable(null);
    setSuggestions([]);
    setNotice(null);
  }

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }

  function handleDateChange(date: string) {
    setSelectedDate(date);
    setDateError(null);
    clearResult();
  }

  function handleTimeChange(time: string) {
    setSelectedTime(time);
    setTimeError(null);
    clearResult();
  }

  function handleGuestsChange(nextGuests: number) {
    setGuests(Math.min(MAX_GUESTS, Math.max(MIN_GUESTS, nextGuests)));
    setGuestsError(null);
    clearResult();
  }

  async function handleCheckAvailability() {
    const nextDateError =
      selectedDate === '' ? 'Please choose a date.' : null;
    const nextTimeError =
      selectedTime === null ? 'Please choose a time.' : null;
    const nextGuestsError =
      guests < MIN_GUESTS || guests > MAX_GUESTS
        ? 'This app supports up to 8 guests per booking.'
        : null;

    setDateError(nextDateError);
    setTimeError(nextTimeError);
    setGuestsError(nextGuestsError);
    setNotice(null);

    if (
      nextDateError !== null ||
      nextTimeError !== null ||
      nextGuestsError !== null ||
      selectedTime === null
    ) {
      setHasSearched(false);
      setFoundTable(null);
      setSuggestions([]);
      return;
    }

    setChecking(true);
    try {
      // Availability includes bookings saved on the phone.
      const savedBookings = await loadBookings();
      const freeTable = findFreeTable(
        selectedDate,
        selectedTime,
        guests,
        savedBookings,
      );

      setHasSearched(true);

      if (freeTable !== null) {
        setFoundTable(freeTable);
        setSuggestions([]);
      } else {
        setFoundTable(null);
        setSuggestions(
          findNearbySlots(selectedDate, selectedTime, guests, savedBookings),
        );
      }
    } finally {
      setChecking(false);
    }
  }

  function handleSuggestionPress(suggestion: TimeSuggestion) {
    setSelectedDate(suggestion.date);
    setSelectedTime(suggestion.time);
    setDateError(null);
    setTimeError(null);
    setHasSearched(false);
    setFoundTable(null);
    setSuggestions([]);
    setNotice(
      `Updated to ${formatBookingDate(suggestion.date)} at ${suggestion.time}. Tap Check availability again.`,
    );
  }

  function handleContinue() {
    if (foundTable === null || selectedTime === null) {
      return;
    }

    assignTable({
      date: selectedDate,
      time: selectedTime,
      guests,
      tableId: foundTable.id,
      tableNumber: foundTable.number,
      preOrderAllowed: isPreOrderAllowed(selectedDate, selectedTime),
    });

    router.replace('/menu');
  }

  const preOrderAllowed =
    selectedTime !== null && isPreOrderAllowed(selectedDate, selectedTime);

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <ScreenHeader title="Book a table" onBack={handleBack} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          {pendingDish !== null && pendingItem !== undefined ? (
            <View
              style={[
                styles.pendingBanner,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Ionicons
                name="bag-handle-outline"
                size={22}
                color={colors.accent}
              />
              <Text style={[styles.pendingText, { color: colors.text }]}>
                Selected dish: {pendingDish.quantity} × {pendingItem.name}. It
                will be added to your pre-order when you continue to the menu.
              </Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Choose a date
            </Text>
            <Text style={[styles.sectionHint, { color: colors.textMuted }]}>
              Next 14 days in Tashkent time
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.dateRow}
            >
              {dateOptions.map((option) => {
                const isSelected = option.date === selectedDate;

                return (
                  <Pressable
                    key={option.date}
                    accessibilityRole="button"
                    accessibilityLabel={option.fullLabel}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => handleDateChange(option.date)}
                    style={({ pressed }) => [
                      styles.dateChip,
                      isSelected
                        ? {
                            backgroundColor: colors.primaryButton,
                            borderColor: colors.primaryButton,
                          }
                        : {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                          },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dateWeekday,
                        {
                          color: isSelected
                            ? colors.primaryButtonText
                            : colors.textMuted,
                        },
                      ]}
                    >
                      {option.weekday}
                    </Text>
                    <Text
                      style={[
                        styles.dateDay,
                        {
                          color: isSelected
                            ? colors.primaryButtonText
                            : colors.text,
                        },
                      ]}
                    >
                      {option.day}
                    </Text>
                    <Text
                      style={[
                        styles.dateMonth,
                        {
                          color: isSelected
                            ? colors.primaryButtonText
                            : colors.textMuted,
                        },
                      ]}
                    >
                      {option.month}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {dateError !== null ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {dateError}
              </Text>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Choose a time
            </Text>
            <Text style={[styles.sectionHint, { color: colors.textMuted }]}>
              Dinner seatings, 18:00–21:30
            </Text>

            <View style={styles.timeGrid}>
              {DINNER_SLOTS.map((slot) => {
                const isSelected = selectedTime === slot;

                return (
                  <Pressable
                    key={slot}
                    accessibilityRole="button"
                    accessibilityLabel={slot}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => handleTimeChange(slot)}
                    style={({ pressed }) => [
                      styles.timeChip,
                      isSelected
                        ? {
                            backgroundColor: colors.primaryButton,
                            borderColor: colors.primaryButton,
                          }
                        : {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                          },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.timeText,
                        {
                          color: isSelected
                            ? colors.primaryButtonText
                            : colors.text,
                        },
                      ]}
                    >
                      {slot}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {timeError !== null ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {timeError}
              </Text>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              Guests
            </Text>

            <View
              style={[
                styles.guestsCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.guestsHeader}>
                <Text style={[styles.guestsCount, { color: colors.text }]}>
                  {formatGuests(guests)}
                </Text>
                <Text style={[styles.guestsHint, { color: colors.textMuted }]}>
                  Tables seat up to 8 guests.
                </Text>
              </View>

              <Stepper
                value={guests}
                itemName="guests"
                onDecrease={() => handleGuestsChange(guests - 1)}
                onIncrease={() => handleGuestsChange(guests + 1)}
                decreaseDisabled={guests <= MIN_GUESTS}
                increaseDisabled={guests >= MAX_GUESTS}
              />

              {guests >= MAX_GUESTS ? (
                <Text style={[styles.hint, { color: colors.textMuted }]}>
                  Larger party? This app supports up to 8 guests per booking.
                </Text>
              ) : null}

              {guestsError !== null ? (
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {guestsError}
                </Text>
              ) : null}
            </View>
          </View>

          {notice !== null ? (
            <View
              style={[
                styles.noticeRow,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Ionicons
                name="information-circle-outline"
                size={22}
                color={colors.accent}
              />
              <Text style={[styles.noticeText, { color: colors.text }]}>
                {notice}
              </Text>
            </View>
          ) : null}

          <AppButton
            label="Check availability"
            icon="search-outline"
            onPress={handleCheckAvailability}
            loading={checking}
          />

          {hasSearched && foundTable !== null ? (
            <View
              style={[
                styles.resultCard,
                { backgroundColor: colors.surface, borderColor: colors.success },
              ]}
            >
              <View style={styles.resultHeader}>
                <View
                  style={[
                    styles.resultIcon,
                    { backgroundColor: colors.background },
                  ]}
                >
                  <Ionicons name="checkmark" size={26} color={colors.success} />
                </View>
                <Text style={[styles.resultTitle, { color: colors.text }]}>
                  Table #{foundTable.number} is free
                </Text>
              </View>

              <Text style={[styles.resultMeta, { color: colors.textMuted }]}>
                {formatBookingDate(selectedDate)}
                {selectedTime !== null ? ` · ${selectedTime}` : ''} ·{' '}
                {formatGuests(guests)}
              </Text>
              <Text style={[styles.resultDetail, { color: colors.text }]}>
                Seats {foundTable.seats} guests · table held for 2 hours
              </Text>

              {pendingDish !== null &&
              pendingItem !== undefined &&
              preOrderAllowed ? (
                <Text style={[styles.resultDetail, { color: colors.text }]}>
                  Your {pendingDish.quantity} × {pendingItem.name} will be
                  added to your pre-order.
                </Text>
              ) : null}

              {!preOrderAllowed ? (
                <View style={styles.cutoffRow}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={20}
                    color={colors.danger}
                  />
                  <Text style={[styles.cutoffText, { color: colors.text }]}>
                    This slot is less than 2 hours away. You can book the
                    table, but pre-order is closed.
                  </Text>
                </View>
              ) : null}

              <AppButton
                label="Continue to menu"
                icon="arrow-forward"
                onPress={handleContinue}
              />
            </View>
          ) : null}

          {hasSearched && foundTable === null ? (
            <View
              style={[
                styles.resultCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.resultHeader}>
                <View
                  style={[
                    styles.resultIcon,
                    { backgroundColor: colors.background },
                  ]}
                >
                  <Ionicons
                    name="calendar-clear-outline"
                    size={24}
                    color={colors.danger}
                  />
                </View>
                <Text style={[styles.resultTitle, { color: colors.text }]}>
                  No table for {formatGuests(guests)} at {selectedTime}
                </Text>
              </View>

              <Text style={[styles.resultMeta, { color: colors.textMuted }]}>
                {formatBookingDate(selectedDate)}
              </Text>

              {suggestions.length > 0 ? (
                <>
                  <Text
                    style={[styles.suggestionsLabel, { color: colors.text }]}
                  >
                    Nearby times you can try
                  </Text>
                  <View style={styles.suggestions}>
                    {suggestions.map((suggestion) => (
                      <Pressable
                        key={`${suggestion.date}-${suggestion.time}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Pick new time ${formatBookingDate(suggestion.date)} at ${suggestion.time}`}
                        onPress={() => handleSuggestionPress(suggestion)}
                        style={({ pressed }) => [
                          styles.suggestion,
                          {
                            backgroundColor: colors.background,
                            borderColor: colors.border,
                          },
                          pressed && styles.pressed,
                        ]}
                      >
                        <Ionicons
                          name="time-outline"
                          size={20}
                          color={colors.accent}
                        />
                        <Text
                          style={[
                            styles.suggestionText,
                            { color: colors.text },
                          ]}
                        >
                          {formatBookingDate(suggestion.date)} ·{' '}
                          {suggestion.time}
                        </Text>
                        <Ionicons
                          name="arrow-forward"
                          size={18}
                          color={colors.textMuted}
                        />
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : (
                <Text style={[styles.resultDetail, { color: colors.textMuted }]}>
                  No nearby tables found. Try another date or fewer guests.
                </Text>
              )}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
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
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  pendingText: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 23,
    fontWeight: '600',
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: typography.button,
    fontWeight: '700',
  },
  sectionHint: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  dateRow: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    paddingRight: spacing.sm,
  },
  dateChip: {
    width: 72,
    minHeight: 86,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  dateWeekday: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  dateDay: {
    fontSize: 24,
    fontWeight: '800',
  },
  dateMonth: {
    fontSize: 13,
    fontWeight: '600',
  },
  timeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  timeChip: {
    flexGrow: 1,
    flexBasis: '22%',
    minHeight: touchTarget,
    minWidth: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  timeText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  guestsCard: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  guestsHeader: {
    gap: 2,
  },
  guestsCount: {
    fontSize: typography.subheading,
    fontWeight: '700',
  },
  guestsHint: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  hint: {
    fontSize: typography.meta,
    lineHeight: 22,
  },
  errorText: {
    fontSize: typography.meta,
    fontWeight: '600',
    lineHeight: 22,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 23,
  },
  resultCard: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  resultIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  resultTitle: {
    flex: 1,
    fontSize: typography.subheading,
    lineHeight: 28,
    fontWeight: '800',
  },
  resultMeta: {
    fontSize: typography.body,
    lineHeight: 26,
    fontWeight: '600',
  },
  resultDetail: {
    fontSize: typography.meta,
    lineHeight: 23,
  },
  cutoffRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  cutoffText: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 23,
    fontWeight: '600',
  },
  suggestionsLabel: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  suggestions: {
    gap: spacing.sm,
  },
  suggestion: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  suggestionText: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 22,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
});
