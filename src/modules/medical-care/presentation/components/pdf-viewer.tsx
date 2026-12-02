import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Versión para web (y para TypeScript): react-native-pdf es nativo y no se puede empaquetar
 * para web, así que aquí solo se muestra un aviso. En iOS y Android se usa pdf-viewer.native.tsx.
 */
export function PdfViewer({ style }: { uri: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.box, style]}>
      <Text style={styles.text}>La vista previa de PDF solo está disponible en la app del teléfono.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  text: { textAlign: 'center' },
});
