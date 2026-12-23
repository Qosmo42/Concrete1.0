import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Accessibility, Colors, Radius, Spacing } from '@/constants/theme';
import { getMenuItemById } from '@/data/menu';
import { formatUZS } from '@/models/helpers';

export default function DishDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const dish = id ? getMenuItemById(id) : undefined;

  if (!dish) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.notFoundTitle}>Dish not found</Text>
        <PrimaryButton
          title="Back to Menu"
          variant="secondary"
          onPress={() => router.back()}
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
      <View style={styles.card}>
        <Image source={dish.image} style={styles.image} resizeMode="cover" />

        <View style={styles.body}>
          <View style={styles.categoryBadge}>
            <Text style={styles.categoryText}>{dish.category}</Text>
          </View>

          <Text style={styles.name}>{dish.name}</Text>
          <Text style={styles.price}>{formatUZS(dish.priceUZS)}</Text>

          <View style={styles.prepBanner}>
            <Text style={styles.prepTitle}>
              ⏱ Preparation time: {dish.prepTimeMinutes} minutes
            </Text>
            <Text style={styles.prepHint}>
              {dish.prepTimeMinutes >= 45
                ? 'Pre-order recommended! Our kitchen starts cooking before you arrive so you never wait.'
                : 'Available for pre-order with your table reservation.'}
            </Text>
          </View>

          <Text style={styles.description}>{dish.description}</Text>

          <View style={styles.ctaContainer}>
            <PrimaryButton
              title="Book & pre-order this dish"
              variant="primary"
              onPress={() =>
                router.push({
                  pathname: '/book',
                  params: { preselectDishId: dish.id },
                })
              }
            />
          </View>
        </View>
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
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  image: {
    width: '100%',
    height: 260,
  },
  body: {
    padding: Spacing.lg,
    gap: 12,
  },
  categoryBadge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  name: {
    fontSize: Accessibility.titleFontSize,
    fontWeight: '800',
    color: Colors.text,
  },
  price: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.accent,
  },
  prepBanner: {
    backgroundColor: Colors.accentSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  prepTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  prepHint: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textMuted,
  },
  description: {
    fontSize: Accessibility.bodyFontSize,
    lineHeight: 25,
    color: Colors.text,
    marginTop: 4,
  },
  ctaContainer: {
    marginTop: Spacing.md,
  },
  notFound: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  notFoundTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.text,
  },
});
