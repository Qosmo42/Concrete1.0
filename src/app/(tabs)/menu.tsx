import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdrasPatternStrip } from '@/components/adras-pattern-strip';
import { AppButton } from '@/components/app-button';
import { radius, spacing, touchTarget, typography } from '@/constants/theme';
import { useBookingDraft } from '@/context/booking-draft-context';
import { useTheme } from '@/context/theme-context';
import { MENU_ITEMS } from '@/data/menu';
import { formatPrice } from '@/utils/format';

type MenuFilter = 'All' | 'Plov' | 'Salads';

const FILTERS: MenuFilter[] = ['All', 'Plov', 'Salads'];

export default function MenuScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { draft, lineItemCount } = useBookingDraft();
  const [filter, setFilter] = useState<MenuFilter>('All');

  const visibleItems = MENU_ITEMS.filter(
    (item) => filter === 'All' || item.category === filter,
  );

  function handleFooterPress() {
    if (draft !== null) {
      router.push('/pre-order');
    } else {
      router.push('/book-table');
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
            Menu
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Slow-cooked plov and fresh salads, made in Tashkent.
          </Text>
          <AdrasPatternStrip height={16} style={styles.strip} />
        </View>

        <View style={styles.filters}>
          {FILTERS.map((option) => {
            const isSelected = filter === option;

            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => setFilter(option)}
                style={({ pressed }) => [
                  styles.filterChip,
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
                    styles.filterLabel,
                    {
                      color: isSelected
                        ? colors.primaryButtonText
                        : colors.text,
                    },
                  ]}
                >
                  {option}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          style={styles.listScroll}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {visibleItems.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={
                item.isAvailable
                  ? `${item.name}, ${formatPrice(item.price)}, ${item.prepTime} minutes prep time. View dish.`
                  : `${item.name}, currently unavailable.`
              }
              accessibilityState={{ disabled: !item.isAvailable }}
              disabled={!item.isAvailable}
              onPress={() =>
                router.push({ pathname: '/menu/[id]', params: { id: item.id } })
              }
              style={({ pressed }) => [
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
                pressed && styles.pressed,
                !item.isAvailable && styles.unavailable,
              ]}
            >
              <Image
                source={item.image}
                style={[styles.cardImage, { backgroundColor: colors.border }]}
                contentFit="cover"
                transition={150}
              />

              <View style={styles.cardBody}>
                <View style={styles.cardTitleRow}>
                  <Text style={[styles.cardName, { color: colors.text }]}>
                    {item.name}
                  </Text>
                  <Text style={[styles.cardPrice, { color: colors.accent }]}>
                    {formatPrice(item.price)}
                  </Text>
                </View>

                <View style={styles.cardMetaRow}>
                  <View style={styles.meta}>
                    <Ionicons
                      name="time-outline"
                      size={19}
                      color={colors.textMuted}
                    />
                    <Text
                      style={[styles.cardMeta, { color: colors.textMuted }]}
                    >
                      {item.prepTime} min
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.viewPill,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.viewText, { color: colors.text }]}>
                      {item.isAvailable ? 'View' : 'Unavailable'}
                    </Text>
                    {item.isAvailable ? (
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.text}
                      />
                    ) : null}
                  </View>
                </View>
              </View>
            </Pressable>
          ))}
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
          <AppButton
            label={
              draft !== null
                ? `Pre-order (${lineItemCount})`
                : 'Book a table to pre-order'
            }
            icon={draft !== null ? 'bag-handle-outline' : 'calendar-outline'}
            onPress={handleFooterPress}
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
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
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
  strip: {
    marginTop: spacing.xs,
    borderRadius: radius.sm,
  },
  filters: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  filterChip: {
    minHeight: touchTarget,
    minWidth: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  filterLabel: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  card: {
    borderWidth: 1,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  cardImage: {
    width: '100%',
    height: 160,
  },
  cardBody: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardName: {
    flex: 1,
    fontSize: typography.subheading,
    lineHeight: 28,
    fontWeight: '700',
  },
  cardPrice: {
    fontSize: typography.body,
    lineHeight: 26,
    fontWeight: '800',
  },
  cardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  cardMeta: {
    fontSize: typography.meta,
  },
  viewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  viewText: {
    fontSize: typography.meta,
    fontWeight: '700',
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  pressed: {
    opacity: 0.82,
  },
  unavailable: {
    opacity: 0.65,
  },
});
