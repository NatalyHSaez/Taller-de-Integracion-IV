import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { Colors } from '@/src/shared/presentation/theme';

/** Archivo elegido por el médico, listo para validar y subir. */
export type PickedFile = {
  uri: string;
  name: string;
  mimeType: string | null;
  /** Bytes, si el sistema lo informa. */
  sizeBytes: number | null;
};

export type PickSource = 'camera' | 'gallery' | 'files';

/** Resultado de un intento: archivo, cancelado o un mensaje para mostrar. */
export type PickResult = { kind: 'file'; file: PickedFile } | { kind: 'cancelled' } | { kind: 'error'; message: string };

function photoName(asset: ImagePicker.ImagePickerAsset): string {
  if (asset.fileName) return asset.fileName;
  const extension = asset.mimeType === 'image/png' ? 'png' : 'jpg';
  return `foto-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${extension}`;
}

/**
 * Abre la cámara, la galería o el selector de archivos. Pide el permiso que
 * corresponda y avisa si el usuario lo niega.
 */
export async function pickAttachment(source: PickSource): Promise<PickResult> {
  try {
    if (source === 'files') {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/jpeg', 'image/png'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return { kind: 'cancelled' };
      const asset = result.assets[0];
      return {
        kind: 'file',
        file: { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null, sizeBytes: asset.size ?? null },
      };
    }

    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return { kind: 'error', message: 'Necesitamos permiso para usar la cámara. Actívalo en los ajustes del teléfono.' };
      }
    } else if (Platform.OS !== 'web') {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        return { kind: 'error', message: 'Necesitamos permiso para ver tus fotos. Actívalo en los ajustes del teléfono.' };
      }
    }

    // quality < 1 hace que iOS entregue JPEG (no HEIC), que es lo que acepta el backend.
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsEditing: false };
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled) return { kind: 'cancelled' };
    const asset = result.assets[0];
    return {
      kind: 'file',
      file: {
        uri: asset.uri,
        name: photoName(asset),
        mimeType: asset.mimeType ?? 'image/jpeg',
        sizeBytes: asset.fileSize ?? null,
      },
    };
  } catch {
    return { kind: 'error', message: 'No se pudo abrir el selector. Intenta nuevamente.' };
  }
}

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

const SOURCES: { source: PickSource; label: string; icon: IconName }[] = [
  { source: 'camera', label: 'Cámara', icon: 'camera-outline' },
  { source: 'gallery', label: 'Galería', icon: 'image-multiple-outline' },
  { source: 'files', label: 'Archivos', icon: 'file-document-outline' },
];

/** Tres botones: cámara, galería y archivos. */
export function AttachmentSourceButtons({
  disabled,
  onPicked,
  onError,
}: {
  disabled?: boolean;
  onPicked: (file: PickedFile) => void;
  onError: (message: string) => void;
}) {
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];

  const choose = async (source: PickSource) => {
    onError('');
    const result = await pickAttachment(source);
    if (result.kind === 'file') onPicked(result.file);
    else if (result.kind === 'error') onError(result.message);
  };

  return (
    <View style={styles.row}>
      {SOURCES.map((item) => (
        <Pressable
          key={item.source}
          accessibilityRole="button"
          accessibilityLabel={`Adjuntar desde ${item.label.toLowerCase()}`}
          disabled={disabled}
          onPress={() => void choose(item.source)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.surface, borderColor: theme.border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
          ]}>
          <MaterialCommunityIcons name={item.icon} size={26} color={theme.primary} />
          <Text style={[styles.label, { color: theme.text }]}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Barra de progreso con porcentaje. */
export function UploadProgress({ fraction, label = 'Subiendo' }: { fraction: number; label?: string }) {
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const percent = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={styles.progress}>
      <Text style={[styles.progressText, { color: theme.mutedText }]}>
        {label}… {percent}%
      </Text>
      <View style={[styles.track, { backgroundColor: theme.border }]}>
        <View style={[styles.fill, { backgroundColor: theme.primary, width: `${percent}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  button: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flex: 1, gap: 6, paddingVertical: 14 },
  label: { fontSize: 14, fontWeight: '700' },
  progress: { gap: 6 },
  progressText: { fontSize: 13, fontWeight: '600' },
  track: { borderRadius: 4, height: 8, overflow: 'hidden' },
  fill: { borderRadius: 4, height: 8 },
});
