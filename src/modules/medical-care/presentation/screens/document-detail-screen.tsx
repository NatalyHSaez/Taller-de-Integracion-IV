import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Image } from 'expo-image';
import { PdfViewer } from '@/src/modules/medical-care/presentation/components/pdf-viewer';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { normalizeApiError, getApiErrorMessage } from '@/src/core/domain/errors';
import {
  documentTitle,
  formatDocumentDate,
  formatFileSize,
  isDocumentMimeType,
  mimeLabel,
  type ClinicalDocument,
} from '@/src/modules/medical-care/domain/clinical-document';
import { documentsGateway } from '@/src/modules/medical-care/application/ports/documents-port';
import {
  DocumentIcon,
  DocumentsEmpty,
  useDocumentsTheme,
} from '@/src/modules/medical-care/presentation/components/documents-ui';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';
import { BrandColors } from '@/src/shared/presentation/theme';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

type DetailParams = { id: string; fileName: string; mimeType: string; sizeBytes: string; createdAt: string };

function documentFromParams(params: Partial<DetailParams>): ClinicalDocument | null {
  if (!params.id || !params.fileName || !params.mimeType || !isDocumentMimeType(params.mimeType)) return null;
  return {
    id: params.id,
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: Number(params.sizeBytes) || 0,
    createdAt: params.createdAt ?? '',
  };
}

function fileErrorMessage(cause: unknown): string {
  const error = normalizeApiError(cause);
  if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
  if (error.status === 403) return 'No tienes permiso para ver este documento.';
  if (error.status === 404) return 'Documento no encontrado.';
  return getApiErrorMessage(cause, 'No se pudo abrir el documento.');
}

type FileState = { status: 'loading'; progress: number } | { status: 'ready'; uri: string } | { status: 'error'; message: string };

export default function DocumentoDetalleScreen() {
  const params = useLocalSearchParams<DetailParams>();
  const router = useRouter();
  const { theme } = useDocumentsTheme();
  const { sessionMode } = useAppState();
  const isBackend = sessionMode === 'backend';
  const document = documentFromParams(params);
  const back = () => router.replace('/documentos');

  const [file, setFile] = useState<FileState>({ status: 'loading', progress: 0 });
  const [attempt, setAttempt] = useState(0);

  const documentId = document?.id;
  const documentName = document?.fileName;

  // Con sesión real descarga el archivo con el token actual y lo guarda en caché.
  useEffect(() => {
    if (!isBackend || !documentId || !documentName) return;
    let active = true;
    setFile({ status: 'loading', progress: 0 });
    documentsGateway().fetchDocumentFile(documentId, documentName, (progress) => {
      if (active) setFile({ status: 'loading', progress });
    })
      .then((uri) => {
        if (active) setFile({ status: 'ready', uri });
      })
      .catch((cause) => {
        if (active) setFile({ status: 'error', message: fileErrorMessage(cause) });
      });
    return () => {
      active = false;
    };
  }, [isBackend, documentId, documentName, attempt]);

  if (!document) {
    return (
      <ThemedView style={styles.screen}>
        <View style={styles.content}>
          <DocumentsEmpty
            icon="file-question-outline"
            title="No encontramos este documento"
            text="Puede que ya no esté disponible. Vuelve a la lista para ver tus documentos."
            action={{ label: 'Volver a documentos', onPress: back }}
          />
        </View>
      </ThemedView>
    );
  }

  const openExternally = async () => {
    if (file.status !== 'ready') return;
    try {
      await documentsGateway().shareDocumentFile(file.uri, document.mimeType, document.fileName);
    } catch (cause) {
      Alert.alert('No se pudo abrir el documento', getApiErrorMessage(cause, 'Intenta nuevamente.'));
    }
  };

  return (
    <ThemedView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <DocumentIcon mimeType={document.mimeType} size={64} />
          <Text selectable style={[styles.title, { color: theme.text }]}>{documentTitle(document.fileName)}</Text>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.rows}>
            <Row icon="file-outline" label="Archivo" value={document.fileName} />
            <Row icon="file-document-outline" label="Formato" value={mimeLabel(document.mimeType)} />
            <Row icon="weight" label="Tamaño" value={formatFileSize(document.sizeBytes)} />
            <Row icon="calendar-outline" label="Subido" value={formatDocumentDate(document.createdAt)} />
          </View>
        </View>

        {isBackend ? (
          <RealViewer
            document={document}
            file={file}
            onRetry={() => setAttempt((value) => value + 1)}
            onOpen={() => void openExternally()}
          />
        ) : (
          <View style={[styles.viewer, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
            <View style={[styles.viewerIcon, { backgroundColor: theme.primarySoft }]}>
              <MaterialCommunityIcons name="file-eye-outline" size={30} color={theme.primary} />
            </View>
            <Text style={[styles.viewerTitle, { color: theme.text }]}>Vista previa no disponible</Text>
            <Text style={[styles.viewerText, { color: theme.mutedText }]}>
              En la vista de ejemplo no hay archivos para abrir.
            </Text>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={back}
          style={({ pressed }) => [styles.button, { borderColor: theme.border, backgroundColor: theme.surface }, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="arrow-left" size={19} color={theme.primary} />
          <Text style={[styles.buttonText, { color: theme.primary }]}>Volver a documentos</Text>
        </Pressable>
      </ScrollView>
    </ThemedView>
  );
}

function RealViewer({
  document,
  file,
  onRetry,
  onOpen,
}: {
  document: ClinicalDocument;
  file: FileState;
  onRetry: () => void;
  onOpen: () => void;
}) {
  const { theme } = useDocumentsTheme();

  if (file.status === 'loading') {
    return (
      <View style={[styles.viewer, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
        <ActivityIndicator color={theme.primary} />
        <Text style={[styles.viewerText, { color: theme.mutedText }]}>
          {file.progress > 0 ? `Descargando… ${Math.round(file.progress * 100)}%` : 'Descargando documento…'}
        </Text>
        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.progressFill, { backgroundColor: theme.primary, width: `${Math.round(file.progress * 100)}%` }]} />
        </View>
      </View>
    );
  }

  if (file.status === 'error') {
    return (
      <DocumentsEmpty
        icon="alert-circle-outline"
        title="No se pudo abrir el documento"
        text={file.message}
        action={{ label: 'Reintentar', onPress: onRetry }}
      />
    );
  }

  if (document.mimeType === 'application/pdf') {
    return (
      <View style={styles.imageBlock}>
        <PdfViewer uri={file.uri} style={styles.pdf} />
        <ActionButton label="Compartir o guardar" icon="share-variant-outline" onPress={onOpen} />
      </View>
    );
  }

  return (
    <View style={styles.imageBlock}>
      <ScrollView
        style={styles.image}
        maximumZoomScale={4}
        minimumZoomScale={1}
        centerContent
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}>
        <Image source={{ uri: file.uri }} contentFit="contain" style={styles.zoomImage} accessibilityLabel={document.fileName} />
      </ScrollView>
      <ActionButton label="Abrir o guardar" icon="share-variant-outline" onPress={onOpen} />
    </View>
  );
}

function ActionButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
      <MaterialCommunityIcons name={icon} size={19} color={BrandColors.onPrimary} />
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function Row({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const { theme } = useDocumentsTheme();
  return (
    <View style={styles.row}>
      <MaterialCommunityIcons name={icon} size={18} color={theme.mutedText} />
      <Text style={[styles.rowLabel, { color: theme.mutedText }]}>{label}</Text>
      <Text selectable style={[styles.rowValue, { color: theme.text }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 16, padding: 16, paddingBottom: 32 },
  pressed: { opacity: 0.78 },
  card: {
    alignItems: 'center', borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, gap: 10, padding: 20,
    shadowColor: BrandColors.shadow, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 2,
  },
  title: { fontSize: 22, fontWeight: '800', lineHeight: 28, marginTop: 4, textAlign: 'center' },
  divider: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth, marginVertical: 6 },
  rows: { alignSelf: 'stretch', gap: 10 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  rowLabel: { fontSize: 14, width: 70 },
  rowValue: { flex: 1, fontSize: 15, fontWeight: '600', textAlign: 'right' },
  viewer: { alignItems: 'center', borderRadius: 16, borderStyle: 'dashed', borderWidth: 1.5, gap: 10, minHeight: 180, justifyContent: 'center', padding: 24 },
  viewerIcon: { alignItems: 'center', borderRadius: 30, height: 60, justifyContent: 'center', marginBottom: 6, width: 60 },
  viewerTitle: { fontSize: 17, fontWeight: '700' },
  viewerText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  imageBlock: { gap: 12 },
  image: { backgroundColor: BrandColors.overlaySubtle, borderRadius: 16, height: 380, width: '100%' },
  primaryButton: {
    alignItems: 'center', backgroundColor: BrandColors.primary, borderRadius: 12, flexDirection: 'row', gap: 8,
    justifyContent: 'center', minHeight: 50, paddingHorizontal: 18,
  },
  primaryButtonText: { color: BrandColors.onPrimary, fontSize: 16, fontWeight: '700' },
  pdf: { backgroundColor: BrandColors.overlaySubtle, borderRadius: 16, height: 460, width: '100%' },
  zoomImage: { height: 380, width: '100%' },
  progressTrack: { alignSelf: 'stretch', borderRadius: 3, height: 6, overflow: 'hidden' },
  progressFill: { height: 6 },
  button: { alignItems: 'center', borderRadius: 12, borderWidth: 1.5, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 50 },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
