import { useRouter } from 'expo-router';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { Accessibility, Colors, Radius, Spacing } from '@/constants/theme';

export default function HomeScreen() {
  const router = useRouter();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.card}>
        <Image
          source={require('@/assets/images/dishes/hero-restaurant.jpg')}
          style={styles.heroImage}
          resizeMode="cover"
          accessibilityLabel="Silk Road Kitchen dining room with traditional Tashkent plov"
        />

        <View style={styles.body}>
          <Text style={styles.title}>Silk Road Kitchen</Text>
          <Text style={styles.subtitle}>
            Family Uzbek Restaurant • Tashkent
          </Text>

          <View style={styles.hoursPill}>
            <Text style={styles.hoursText}>Open daily 11:00–23:00</Text>
          </View>

          <Text style={styles.description}>
            Reserve your table and pre-order freshly cooked plov, shashlik, and
            salads so dinner is steaming hot the moment your family sits down.
          </Text>

          <View style={styles.actions}>
            <PrimaryButton
              title="Book a table"
              variant="primary"
              onPress={() => router.push('/book')}
            />
            <PrimaryButton
              title="View menu"
              variant="secondary"
              onPress={() => router.push('/(tabs)/menu')}
            />
          </View>

          <View style={styles.tipBox}>
            <Text style={styles.tipTitle}>Kitchen Tip from Chef Malika</Text>
            <Text style={styles.tipBody}>
              Our Tashkent plov takes 60 minutes to prepare. Pre-order at least
              2 hours before your arrival for zero waiting on Friday &amp;
              Saturday nights.
            </Text>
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
  heroImage: {
    width: '100%',
    height: 240,
  },
  body: {
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  title: {
    fontSize: Accessibility.titleFontSize,
    fontWeight: '800',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.accent,
  },
  hoursPill: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.accentSoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    marginTop: 4,
  },
  hoursText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.accent,
  },
  description: {
    fontSize: Accessibility.bodyFontSize,
    lineHeight: 24,
    color: Colors.textMuted,
    marginTop: 6,
  },
  actions: {
    gap: 12,
    marginTop: Spacing.md,
  },
  tipBox: {
    marginTop: Spacing.md,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderLeftWidth: 4,
    borderLeftColor: Colors.accent,
  },
  tipTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 4,
  },
  tipBody: {
    fontSize: 14,
    lineHeight: 21,
    color: Colors.textMuted,
  },
});
