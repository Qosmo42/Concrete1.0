import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/app-button';
import { ScreenHeader } from '@/components/screen-header';
import { Stepper } from '@/components/stepper';
import { radius, spacing, typography } from '@/constants/theme';
import { useBookingDraft } from '@/context/booking-draft-context';
import { useTheme } from '@/context/theme-context';
import { MENU_ITEMS } from '@/data/menu';
import { formatPrice } from '@/utils/format';

const MAX_QUANTITY = 20;

export default function DishDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const router = useRouter();
  const { draft, addDish, queuePendingDish } = useBookingDraft();
  const [quantity, setQuantity] = useState(1);

  const item = MENU_ITEMS.find((entry) => entry.id === id);

  function goBackToMenu() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/menu');
    }
  }

  if (item === undefined) {
    return (
      <SafeAreaView
        style={[styles.screen, { backgroundColor: colors.background }]}
        edges={['top', 'left', 'right', 'bottom']}
      >
        <ScreenHeader title="Dish details" onBack={goBackToMenu} />
        <View style={styles.notFound}>
          <Ionicons
            name="restaurant-outline"
            size={56}
            color={colors.textMuted}
          />
          <Text style={[styles.notFoundTitle, { color: colors.text }]}>
            Dish not found
          </Text>
          <Text style={[styles.notFoundText, { color: colors.textMuted }]}>
            This dish is not on the menu anymore.
          </Text>
          <AppButton
            label="Back to menu"
            onPress={() => router.replace('/menu')}
            style={styles.notFoundButton}
          />
        </View>
      </SafeAreaView>
    );
  }

  const inPreOrder =
    draft?.items.find((entry) => entry.menuItemId === item.id)?.quantity ?? 0;

  function handleAdd() {
    if (item === undefined || !item.isAvailable) {
      return;
    }

    if (draft === null) {
      // No table booked yet: keep the selected dish and send the guest to the
      // booking form. It is added to the draft once a table is available.
      queuePendingDish({ menuItemId: item.id, quantity });
      router.push('/book-table');
      return;
    }

    addDish(item.id, quantity);
    goBackToMenu();
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <ScreenHeader title="Dish details" onBack={goBackToMenu} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <Image
            source={item.image}
            style={[styles.photo, { backgroundColor: colors.border }]}
            contentFit="cover"
            transition={200}
            accessibilityLabel={item.name}
          />

          <View style={styles.titleBlock}>
            <Text
              accessibilityRole="header"
              style={[styles.name, { color: colors.text }]}
            >
              {item.name}
            </Text>
            <View style={styles.metaRow}>
              <Text style={[styles.price, { color: colors.accent }]}>
                {formatPrice(item.price)}
              </Text>
              <View
                style={[
                  styles.prepPill,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={18}
                  color={colors.textMuted}
                />
                <Text style={[styles.prepText, { color: colors.textMuted }]}>
                  {item.prepTime} min prep
                </Text>
              </View>
            </View>
          </View>

          <Text style={[styles.description, { color: colors.text }]}>
            {item.description}
          </Text>

          {!item.isAvailable ? (
            <View
              style={[
                styles.notice,
                { backgroundColor: colors.surface, borderColor: colors.danger },
              ]}
            >
              <Ionicons
                name="alert-circle-outline"
                size={22}
                color={colors.danger}
              />
              <Text style={[styles.noticeText, { color: colors.danger }]}>
                This dish is currently unavailable.
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.qtyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.qtyHeader}>
              <Text style={[styles.qtyLabel, { color: colors.text }]}>
                Quantity
              </Text>
              {inPreOrder > 0 ? (
                <Text style={[styles.inCart, { color: colors.textMuted }]}>
                  In your pre-order: {inPreOrder}
                </Text>
              ) : null}
            </View>

            <Stepper
              value={quantity}
              itemName={item.name}
              onDecrease={() =>
                setQuantity((current) => Math.max(1, current - 1))
              }
              onIncrease={() =>
                setQuantity((current) =>
                  Math.min(MAX_QUANTITY, current + 1),
                )
              }
              decreaseDisabled={quantity <= 1}
              increaseDisabled={quantity >= MAX_QUANTITY || !item.isAvailable}
            />

            <View style={styles.lineTotalRow}>
              <Text style={[styles.lineTotalLabel, { color: colors.textMuted }]}>
                Line total
              </Text>
              <Text style={[styles.lineTotalValue, { color: colors.accent }]}>
                {formatPrice(item.price * quantity)}
              </Text>
            </View>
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
            label="Add to pre-order"
            icon="bag-add-outline"
            onPress={handleAdd}
            disabled={!item.isAvailable}
          />
          {draft === null ? (
            <View style={styles.hintRow}>
              <Ionicons
                name="information-circle-outline"
                size={20}
                color={colors.textMuted}
              />
              <Text style={[styles.footerHint, { color: colors.textMuted }]}>
                No booking draft yet. Next you will pick a table, and your dish
                is kept.
              </Text>
            </View>
          ) : null}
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
    gap: spacing.lg,
  },
  photo: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radius.xl,
  },
  titleBlock: {
    gap: spacing.sm,
  },
  name: {
    fontSize: typography.heading,
    lineHeight: 34,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  price: {
    fontSize: typography.heading,
    fontWeight: '800',
  },
  prepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  prepText: {
    fontSize: typography.meta,
    fontWeight: '600',
  },
  description: {
    fontSize: typography.body,
    lineHeight: 28,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.meta,
    fontWeight: '600',
    lineHeight: 22,
  },
  qtyCard: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.xl,
  },
  qtyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  qtyLabel: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  inCart: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: typography.meta,
  },
  lineTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  lineTotalLabel: {
    fontSize: typography.meta,
  },
  lineTotalValue: {
    fontSize: typography.button,
    fontWeight: '800',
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
    gap: spacing.sm,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  footerHint: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 22,
  },
  notFound: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  notFoundTitle: {
    fontSize: typography.heading,
    fontWeight: '800',
  },
  notFoundText: {
    fontSize: typography.body,
    textAlign: 'center',
  },
  notFoundButton: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
});
