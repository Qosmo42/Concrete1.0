import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdrasPatternStrip } from '@/components/adras-pattern-strip';
import { AppButton } from '@/components/app-button';
import { ThemeToggle } from '@/components/theme-toggle';
import { radius, spacing, typography } from '@/constants/theme';
import { useTheme } from '@/context/theme-context';

const heroPhoto = require('@/assets/images/hero-plov.png');

// Stacked translucent bands make a soft dark scrim at the bottom of the hero
// without needing a gradient library.
const HERO_SCRIM_BANDS = [
  { height: '78%', opacity: 0.18 },
  { height: '66%', opacity: 0.2 },
  { height: '54%', opacity: 0.22 },
  { height: '42%', opacity: 0.24 },
  { height: '30%', opacity: 0.26 },
  { height: '20%', opacity: 0.28 },
] as const;

const HOME_HIGHLIGHTS = [
  {
    icon: 'time-outline' as const,
    text: 'Pre-order at least 2 hours ahead and skip the wait.',
  },
  {
    icon: 'people-outline' as const,
    text: 'Tables for 1–8 guests, every evening.',
  },
];

export default function HomeScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <View style={styles.topBar}>
            <Text style={[styles.eyebrow, { color: colors.textMuted }]}>
              UZBEK KITCHEN
            </Text>
            <ThemeToggle />
          </View>

          <View
            style={[
              styles.heroCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Image
              source={heroPhoto}
              style={styles.heroPhoto}
              contentFit="cover"
              transition={200}
              accessibilityLabel="Slow-cooked Tashkent plov on a ceramic plate"
            />

            {/* Dark translucent scrim keeps the white title easy to read. */}
            {HERO_SCRIM_BANDS.map((band) => (
              <View
                key={band.height}
                pointerEvents="none"
                style={[
                  styles.heroScrimBand,
                  {
                    height: band.height,
                    opacity: band.opacity,
                    backgroundColor: colors.heroScrimStrong,
                  },
                ]}
              />
            ))}

            <AdrasPatternStrip height={16} />

            <View style={styles.heroContent}>
              <Text
                accessibilityRole="header"
                style={[styles.heroTitle, { color: colors.heroTitle }]}
              >
                Silk Road Kitchen
              </Text>
              <Text style={[styles.heroHours, { color: colors.heroSubtitle }]}>
                Open daily 11:00–23:00
              </Text>
            </View>
          </View>

          <View style={styles.introBlock}>
            <Text style={[styles.tagline, { color: colors.text }]}>
              Slow-cooked plov, bright salads, and a table kept for you.
            </Text>
            <Text style={[styles.intro, { color: colors.textMuted }]}>
              Book ahead and our kitchen will start on your favourite dishes
              before you arrive.
            </Text>
          </View>

          <View style={styles.actions}>
            <AppButton
              label="Book a table"
              icon="calendar-outline"
              onPress={() => router.push('/book-table')}
            />
            <AppButton
              label="View menu"
              icon="book-outline"
              variant="secondary"
              onPress={() => router.navigate('/menu')}
            />
          </View>

          <View
            style={[
              styles.infoCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {HOME_HIGHLIGHTS.map((highlight) => (
              <View key={highlight.text} style={styles.infoRow}>
                <Ionicons
                  name={highlight.icon}
                  size={22}
                  color={colors.accent}
                />
                <Text style={[styles.infoText, { color: colors.textMuted }]}>
                  {highlight.text}
                </Text>
              </View>
            ))}
          </View>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
  },
  eyebrow: {
    fontSize: typography.meta,
    fontWeight: '700',
    letterSpacing: 2,
  },
  heroCard: {
    height: 340,
    borderWidth: 1,
    borderRadius: radius.xxl,
    overflow: 'hidden',
  },
  heroPhoto: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  heroScrimBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  heroContent: {
    position: 'absolute',
    left: spacing.xl,
    right: spacing.xl,
    bottom: spacing.xl,
    gap: spacing.xs,
  },
  heroTitle: {
    fontSize: typography.largeHeading,
    lineHeight: 38,
    fontWeight: '800',
  },
  heroHours: {
    fontSize: typography.body,
    lineHeight: 24,
    fontWeight: '500',
  },
  introBlock: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  tagline: {
    fontSize: typography.subheading,
    lineHeight: 30,
    fontWeight: '700',
  },
  intro: {
    fontSize: typography.body,
    lineHeight: 27,
  },
  actions: {
    gap: spacing.md,
  },
  infoCard: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  infoText: {
    flex: 1,
    fontSize: typography.meta,
    lineHeight: 23,
  },
});
