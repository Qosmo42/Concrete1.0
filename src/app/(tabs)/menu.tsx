import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { MENU_CATEGORIES, MENU_ITEMS } from '@/data/menu';
import { formatUZS } from '@/models/helpers';
import { MenuCategory } from '@/models/types';
import { Colors, Radius, Spacing } from '@/constants/theme';

type FilterOption = 'All' | MenuCategory;

export default function MenuScreen() {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState<FilterOption>('All');

  const filters: FilterOption[] = ['All', ...MENU_CATEGORIES];
  const visibleCategories =
    selectedCategory === 'All' ? MENU_CATEGORIES : [selectedCategory];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.intro}>
        Tap any dish for details, prep time, and pre-ordering.
      </Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {filters.map((cat) => {
          const isActive = cat === selectedCategory;
          return (
            <Pressable
              key={cat}
              onPress={() => setSelectedCategory(cat)}
              accessibilityRole="button"
              style={[styles.chip, isActive && styles.chipActive]}
            >
              <Text
                style={[styles.chipLabel, isActive && styles.chipLabelActive]}
              >
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {visibleCategories.map((category) => {
        const dishes = MENU_ITEMS.filter((item) => item.category === category);
        return (
          <View key={category} style={styles.section}>
            <Text style={styles.sectionTitle}>{category}</Text>
            <View style={styles.list}>
              {dishes.map((dish) => (
                <Pressable
                  key={dish.id}
                  onPress={() =>
                    router.push({
                      pathname: '/dish/[id]',
                      params: { id: dish.id },
                    })
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.card,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Image
                    source={dish.image}
                    style={styles.thumb}
                    resizeMode="cover"
                  />
                  <View style={styles.cardInfo}>
                    <Text style={styles.dishName}>{dish.name}</Text>
                    <Text style={styles.dishPrice}>
                      {formatUZS(dish.priceUZS)}
                    </Text>
                    <View style={styles.metaRow}>
                      <Text style={styles.prepTime}>
                        ⏱ {dish.prepTimeMinutes} min prep
                      </Text>
                      {dish.prepTimeMinutes >= 45 && (
                        <View style={styles.preorderTag}>
                          <Text style={styles.preorderTagText}>
                            Best pre-ordered
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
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
  },
  intro: {
    fontSize: 15,
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  filterRow: {
    gap: 8,
    paddingVertical: 6,
    marginBottom: Spacing.md,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
  },
  chipLabelActive: {
    color: '#FFFFFF',
  },
  section: {
    marginBottom: Spacing.lg,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: Colors.primary,
    marginBottom: Spacing.sm,
  },
  list: {
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 14,
  },
  cardPressed: {
    opacity: 0.85,
  },
  thumb: {
    width: 88,
    height: 88,
    borderRadius: Radius.sm,
  },
  cardInfo: {
    flex: 1,
    gap: 4,
  },
  dishName: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.text,
  },
  dishPrice: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.accent,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  prepTime: {
    fontSize: 14,
    color: Colors.textMuted,
    fontWeight: '600',
  },
  preorderTag: {
    backgroundColor: Colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  preorderTagText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
  },
  chevron: {
    fontSize: 28,
    color: Colors.textMuted,
    paddingHorizontal: 4,
  },
});
