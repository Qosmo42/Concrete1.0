import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing, touchTarget } from '@/constants/theme';
import { useTheme } from '@/context/theme-context';

type StepperProps = {
  value: number;
  itemName: string;
  onDecrease: () => void;
  onIncrease: () => void;
  decreaseDisabled?: boolean;
  increaseDisabled?: boolean;
};

// Large minus / value / plus control used for quantities and guest counts.
export function Stepper({
  value,
  itemName,
  onDecrease,
  onIncrease,
  decreaseDisabled = false,
  increaseDisabled = false,
}: StepperProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${itemName} quantity`}
        accessibilityState={{ disabled: decreaseDisabled }}
        disabled={decreaseDisabled}
        onPress={onDecrease}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.background, borderColor: colors.border },
          pressed && styles.pressed,
          decreaseDisabled && styles.disabled,
        ]}
      >
        <Ionicons name="remove" size={24} color={colors.text} />
      </Pressable>

      <Text
        accessibilityLabel={`${itemName} quantity ${value}`}
        style={[styles.value, { color: colors.text }]}
      >
        {value}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${itemName} quantity`}
        accessibilityState={{ disabled: increaseDisabled }}
        disabled={increaseDisabled}
        onPress={onIncrease}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.background, borderColor: colors.border },
          pressed && styles.pressed,
          increaseDisabled && styles.disabled,
        ]}
      >
        <Ionicons name="add" size={24} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  button: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  value: {
    minWidth: 36,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.4,
  },
});
