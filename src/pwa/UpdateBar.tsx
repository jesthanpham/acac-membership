import { StyleSheet } from 'react-native';
import { Banner } from '@/ui/kit';
import { applyUpdate } from './updates';

export function UpdateBar() {
  return <Banner text="Update ready." actionLabel="Reload" onAction={applyUpdate} style={styles.bar} />;
}

/** It runs edge to edge above the tab bar, so no corners. */
const styles = StyleSheet.create({ bar: { borderRadius: 0 } });
