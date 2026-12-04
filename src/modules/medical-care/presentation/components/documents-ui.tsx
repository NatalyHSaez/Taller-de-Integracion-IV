import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  documentTitle,
  formatDocumentDate,
  formatFileSize,
  mimeLabel,
  type ClinicalDocument,
  type DocumentMimeType,
} from '@/src/modules/medical-care/domain/clinical-document';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { AccentColors, BrandColors, Colors, StatusColors } from '@/src/shared/presentation/theme';

/**
 * Piezas visuales de Documentos con el lenguaje de Seguimiento: cabecera azul,
 * tarjetas blancas con ícono en recuadro de color.
 */

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function useDocumentsTheme() {
  const dark = useColorScheme() === 'dark';
  return { theme: Colors[dark ? 'dark' : 'light'], accent: AccentColors[dark ? 'dark' : 'light'] };
}

const MIME_ICONS: Record<DocumentMimeType, IconName> = {
  'application/pdf': 'file-pdf-box',
  'image/jpeg': 'file-image-outline',
  'image/png': 'file-image-outline',
};

export function useMimeTone(mimeType: DocumentMimeType) {
  const { theme, accent } = useDocumentsTheme();
  if (mimeType === 'application/pdf') return { background: accent.purpleSoft, foreground: accent.purple };
  return { background: theme.primarySoft, foreground: theme.primary };
}

function countLabel(total: number): string {
  return total === 1 ? '1 documento' : `${total} documentos`;
}

export function DocumentsHero({ total }: { total: number | null }) {
  return (
    <View style={styles.hero}>
      <View style={styles.heroDecorationTop} />
      <View style={styles.heroDecorationBottom} />
      <View style={styles.heroTopRow}>
        <View style={styles.flex}>
          <Text style={styles.eyebrow}>TU HISTORIAL CLÍNICO</Text>
          <Text accessibilityRole="header" style={styles.heroTitle}>Documentos</Text>
          <Text style={styles.heroSubtitle}>Recetas, órdenes de exámenes y archivos de tus consultas.</Text>
        </View>
        <View style={styles.heroIcon}>
          <MaterialCommunityIcons name="file-document-multiple-outline" size={30} color={BrandColors.onPrimary} />
        </View>
      </View>
      {total !== null && (
        <View style={styles.countChip} accessibilityLabel={countLabel(total)}>
          <Text style={styles.countText}>{countLabel(total)}</Text>
        </View>
      )}
    </View>
  );
}

export function DocumentIcon({ mimeType, size = 50 }: { mimeType: DocumentMimeType; size?: number }) {
  const tone = useMimeTone(mimeType);
  return (
    <View style={[styles.iconBox, { backgroundColor: tone.background, height: size, width: size, borderRadius: size * 0.24 }]}>
      <MaterialCommunityIcons name={MIME_ICONS[mimeType]} size={size * 0.52} color={tone.foreground} />
    </View>
  );
}

/** Tarjeta de un documento. Sin `onOpen` no es pulsable (todavía no hay visor con datos reales). */
export function DocumentCard({ document, onOpen }: { document: ClinicalDocument; onOpen?: () => void }) {
  const { theme } = useDocumentsTheme();
  const title = documentTitle(document.fileName);
  const tag = mimeLabel(document.mimeType);
  const size = formatFileSize(document.sizeBytes);
  const date = formatDocumentDate(document.createdAt);
  return (
    <Pressable
      accessibilityRole={onOpen ? 'button' : undefined}
      accessibilityLabel={`Documento ${title}, ${tag}, ${size}${date ? `, subido el ${date}` : ''}`}
      disabled={!onOpen}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, pressed && !!onOpen && styles.pressed]}>
      <DocumentIcon mimeType={document.mimeType} />
      <View style={styles.cardCopy}>
        <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={2}>{title}</Text>
        <View style={styles.cardMeta}>
          <View style={[styles.formatTag, { borderColor: theme.border }]}>
            <Text style={[styles.formatText, { color: theme.mutedText }]}>{tag}</Text>
          </View>
          <Text style={[styles.metaText, { color: theme.mutedText }]}>{size}</Text>
        </View>
        {!!date && <Text style={[styles.metaText, { color: theme.mutedText }]}>{date}</Text>}
      </View>
      {!!onOpen && (
        <View style={[styles.chevron, { backgroundColor: theme.primarySoft }]}>
          <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} />
        </View>
      )}
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const { theme } = useDocumentsTheme();
  return <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>{children}</Text>;
}

export function InfoNotice({ text }: { text: string }) {
  return (
    <View style={[styles.notice, { backgroundColor: StatusColors.info.background }]}>
      <MaterialCommunityIcons name="information-outline" size={19} color={StatusColors.info.foreground} />
      <Text style={[styles.noticeText, { color: StatusColors.info.foreground }]}>{text}</Text>
    </View>
  );
}

export function DocumentsEmpty({ icon = 'folder-open-outline', title, text, action }: {
  icon?: IconName;
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
}) {
  const { theme } = useDocumentsTheme();
  return (
    <View style={[styles.empty, { borderColor: theme.border, backgroundColor: theme.surfaceMuted }]}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
        <MaterialCommunityIcons name={icon} size={28} color={theme.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.emptyText, { color: theme.mutedText }]}>{text}</Text>
      {!!action && (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          style={({ pressed }) => [styles.emptyButton, { backgroundColor: theme.primary }, pressed && styles.pressed]}>
          <Text style={[styles.emptyButtonText, { color: theme.onPrimary }]}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.78 },
  hero: { backgroundColor: BrandColors.primary, borderRadius: 22, gap: 18, overflow: 'hidden', padding: 20, position: 'relative' },
  heroDecorationTop: {
    backgroundColor: BrandColors.heroHighlight, borderRadius: 80, height: 150, opacity: 0.5,
    position: 'absolute', right: -55, top: -65, width: 150,
  },
  heroDecorationBottom: {
    backgroundColor: BrandColors.heroAccent, borderRadius: 65, bottom: -70, height: 130, left: -45,
    opacity: 0.3, position: 'absolute', width: 130,
  },
  heroTopRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  eyebrow: { color: BrandColors.onPrimaryEyebrow, fontSize: 13, fontWeight: '700', letterSpacing: 0.7, lineHeight: 18 },
  heroTitle: { color: BrandColors.onPrimary, fontSize: 27, fontWeight: '800', lineHeight: 33, marginTop: 4 },
  heroSubtitle: { color: BrandColors.onPrimaryMuted, fontSize: 15, lineHeight: 21, marginTop: 4 },
  heroIcon: {
    alignItems: 'center', backgroundColor: BrandColors.overlay, borderColor: BrandColors.overlayBorder,
    borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, height: 56, justifyContent: 'center', width: 56,
  },
  countChip: {
    alignSelf: 'flex-start', backgroundColor: BrandColors.overlaySubtle, borderColor: BrandColors.overlay,
    borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 6,
  },
  countText: { color: BrandColors.onPrimary, fontSize: 14, fontWeight: '700' },
  sectionTitle: { fontSize: 20, fontWeight: '700', lineHeight: 26 },
  iconBox: { alignItems: 'center', justifyContent: 'center' },
  card: {
    alignItems: 'center', borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 14,
    padding: 14, shadowColor: BrandColors.shadow, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.1,
    shadowRadius: 12, elevation: 2,
  },
  cardCopy: { flex: 1, gap: 6 },
  cardTitle: { fontSize: 17, fontWeight: '700', lineHeight: 23 },
  cardMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaText: { fontSize: 13, fontWeight: '600' },
  formatTag: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1 },
  formatText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  chevron: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  notice: { alignItems: 'flex-start', borderRadius: 12, flexDirection: 'row', gap: 8, padding: 12 },
  noticeText: { flex: 1, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  empty: { alignItems: 'center', borderRadius: 16, borderStyle: 'dashed', borderWidth: 1.5, gap: 6, padding: 22 },
  emptyIcon: { alignItems: 'center', borderRadius: 28, height: 56, justifyContent: 'center', marginBottom: 4, width: 56 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  emptyButton: { borderRadius: 12, marginTop: 8, paddingHorizontal: 18, paddingVertical: 11 },
  emptyButtonText: { fontSize: 15, fontWeight: '700' },
});
