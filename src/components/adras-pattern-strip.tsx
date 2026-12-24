import { Image } from 'expo-image';
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '@/context/theme-context';

const ADRAS_LIGHT = require('@/assets/images/adras-light.png');
const ADRAS_DARK = require('@/assets/images/adras-dark.png');

const STRIP_HEIGHT = 16;
const MIN_STRIP_HEIGHT = 14;
const MAX_STRIP_HEIGHT = 18;

type AdrasPatternStripProps = {
  height?: number;
  style?: StyleProp<ViewStyle>;
};

// Thin decorative strip of Uzbek adras diamonds. It uses a local texture image
// (texture swaps with the active theme) and is intentionally hidden from screen
// readers. Keep it as a thin strip or divider: never behind text or buttons.
export function AdrasPatternStrip({
  height = STRIP_HEIGHT,
  style,
}: AdrasPatternStripProps) {
  const { colors, mode } = useTheme();
  const source = mode === 'dark' ? ADRAS_DARK : ADRAS_LIGHT;
  const stripHeight = Math.min(
    MAX_STRIP_HEIGHT,
    Math.max(MIN_STRIP_HEIGHT, height),
  );

  return (
    <View
      style={[
        styles.container,
        { height: stripHeight, backgroundColor: colors.background },
        style,
      ]}
      accessible={false}
      importantForAccessibility="no"
      accessibilityElementsHidden
      aria-hidden={true}
      pointerEvents="none"
    >
      <Image
        source={source}
        style={styles.image}
        contentFit="fill"
        accessible={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
