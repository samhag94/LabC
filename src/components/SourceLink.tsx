/** A link to the page that a text comes from. */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Linking, Pressable, StyleSheet, Text } from 'react-native';
import { COLORS } from './theme';

export function openLink(url: string): void {
  Linking.openURL(url).catch((error: unknown) => console.warn('Kunde inte öppna länken', error));
}

export function SourceLink({ label, url }: { label: string; url: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => openLink(url)} style={styles.link}>
      <Text style={styles.text}>{label}</Text>
      <MaterialCommunityIcons name="open-in-new" size={16} color={COLORS.forest} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  text: { flexShrink: 1, fontSize: 15, color: COLORS.forest, textDecorationLine: 'underline' },
});
