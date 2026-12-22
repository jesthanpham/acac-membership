import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, space, touch, type } from '@/ui/theme';
import { applyUpdate } from './updates';

export function UpdateBar() {
  return (
    <View accessibilityLiveRegion="polite" style={styles.bar}>
      <Text style={styles.text}>Update ready.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Reload" onPress={applyUpdate} style={styles.button}>
        <Text style={[styles.text, styles.action]}>Reload</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingLeft: space.lg, paddingRight: space.sm, backgroundColor: color.forest },
  text: { ...type.bodyStrong, color: color.onDark },
  button: { minHeight: touch, justifyContent: 'center', paddingHorizontal: space.sm },
  action: { textDecorationLine: 'underline' },
});
