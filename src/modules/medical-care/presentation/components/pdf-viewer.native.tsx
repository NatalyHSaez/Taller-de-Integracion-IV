import type { StyleProp, ViewStyle } from 'react-native';
import Pdf from 'react-native-pdf';

/** Vista previa inline del PDF dentro de la app (módulo nativo: solo iOS y Android). */
export function PdfViewer({ uri, style }: { uri: string; style?: StyleProp<ViewStyle> }) {
  return <Pdf source={{ uri, cache: false }} style={style} />;
}
