import React from 'react';
import { Linking, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Download, ShieldAlert } from 'lucide-react-native';
import { ApkReleaseInfo } from '../../services/apkReleaseCheck';
import { APP_VERSION } from '../../config/appVersion';
import { Badge, Button } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

export function ApkUpdateModal({
  release,
  onDismiss,
}: {
  release: ApkReleaseInfo | null;
  onDismiss: () => void;
}) {
  if (!release) return null;

  const handleDownload = async () => {
    try {
      await Linking.openURL(release.downloadUrl);
    } catch {
      try {
        await Linking.openURL(release.releaseUrl);
      } catch {
        // Silencioso se o sistema bloquear o link.
      }
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!release.mandatory) onDismiss();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.iconWrap}>
              {release.mandatory ? (
                <ShieldAlert size={22} color={colors.dangerText} />
              ) : (
                <Download size={22} color={colors.accentPrimary} />
              )}
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.title}>Nova versão disponível</Text>
              <View style={styles.badges}>
                <Badge label={`v${APP_VERSION} → v${release.version}`} tone="accent" />
                {release.mandatory ? <Badge label="Obrigatória" tone="danger" /> : null}
              </View>
            </View>
          </View>

          <ScrollView style={styles.notesScroll} contentContainerStyle={{ gap: spacing.xs }}>
            <Text style={styles.notesLabel}>O que mudou</Text>
            <Text style={styles.notesText}>{release.notes}</Text>
          </ScrollView>

          <View style={styles.actions}>
            <Button
              label="Baixar e instalar"
              onPress={handleDownload}
              icon={<Download size={iconSize.sm} color={colors.textOnAccent} />}
            />
            {!release.mandatory ? (
              <Button label="Lembrar depois" variant="secondary" onPress={onDismiss} />
            ) : (
              <Text style={styles.mandatoryHint}>
                Esta atualização é obrigatória para continuar usando o Vessal.
              </Text>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.bgOverlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...type.heading,
    color: colors.textPrimary,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  notesScroll: {
    maxHeight: 200,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  notesLabel: {
    ...type.caption,
    fontWeight: '700',
    color: colors.accentPrimary,
  },
  notesText: {
    ...type.body,
    color: colors.textSecondary,
    lineHeight: 21,
  },
  actions: {
    gap: spacing.sm,
  },
  mandatoryHint: {
    ...type.caption,
    color: colors.dangerText,
    textAlign: 'center',
  },
});
