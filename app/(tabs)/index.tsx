import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { StyleSheet } from 'react-native';

export default function ResumenScreen() {
  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Resumen de salud</ThemedText>
      <ThemedText>Presión, glucemia, peso y alertas activas (pendiente).</ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24 },
});