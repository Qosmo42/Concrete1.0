import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';

import { radius, touchTarget } from '@/constants/theme';
import { useTheme } from '@/context/theme-context';

// Compact Light/Dark switch shown in the top-right corner of the Home header.
// Tapping it flips between light and dark; the choice is saved in AsyncStorage.
export function ThemeToggle() {
  const { colors, mode, setTheme } = useTheme();
  const nextMode = mode === 'dark' ? 'light' : 'dark';
  const iconName = mode === 'dark' ? 'sunny-outline' : 'moon-outline';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        mode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
      }
      accessibilityHint="Changes the app colors and remembers your choice"
      onPress={() => setTheme(nextMode)}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={iconName} size={24} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: touchTarget,
    height: touchTarget,
    minWidth: touchTarget,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  pressed: {
    opacity: 0.7,
  },
});
