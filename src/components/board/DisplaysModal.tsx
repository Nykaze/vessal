import React from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Check, Copy, Monitor, ShieldOff, X } from 'lucide-react-native';
import { Campaign, TableDisplay } from '../../types/domain';
import { Badge } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';

export const WEB_DISPLAY_URL = 'https://nykaze.github.io/vessal/';

export function DisplaysModal({
  visible,
  onClose,
  campaign,
  displays,
  followCameraEnabled,
  onToggleFollowCamera,
  onApprove,
  onRevoke,
}: {
  visible: boolean;
  onClose: () => void;
  campaign: Campaign;
  displays: TableDisplay[];
  followCameraEnabled: boolean;
  onToggleFollowCamera: (next: boolean) => void;
  onApprove: (display: TableDisplay) => void;
  onRevoke: (display: TableDisplay) => void;
}) {
  const code = campaign.display_code ?? '------';

  const handleCopy = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    Alert.alert('Copiado', `${label} copiado para a área de transferência.`);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Monitor size={iconSize.md} color={colors.accentPrimary} />
              <Text style={styles.title}>Telão da mesa</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Fechar">
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.codeCard}>
              <Text style={styles.codeCaption}>Código curto da mesa</Text>
              <Text style={styles.codeValue}>{code}</Text>
              <View style={styles.codeActions}>
                <Pressable onPress={() => handleCopy(code, 'Código da mesa')} style={styles.copyBtn}>
                  <Copy size={16} color={colors.textOnAccent} />
                  <Text style={styles.copyBtnText}>Copiar código</Text>
                </Pressable>
                <Pressable onPress={() => handleCopy(WEB_DISPLAY_URL, 'Link do Telão')} style={styles.linkBtn}>
                  <Copy size={16} color={colors.textPrimary} />
                  <Text style={styles.linkBtnText}>Copiar link</Text>
                </Pressable>
              </View>
              <Text style={styles.urlHint}>{WEB_DISPLAY_URL}</Text>
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: spacing.sm }}>
                <Text style={styles.rowLabel}>Seguir câmera do mestre</Text>
                <Text style={styles.rowSub}>Sincroniza pan e zoom do app com telões aprovados.</Text>
              </View>
              <Switch
                value={followCameraEnabled}
                onValueChange={onToggleFollowCamera}
                trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                thumbColor={colors.textPrimary}
              />
            </View>

            <Text style={styles.sectionLabel}>Dispositivos pareados</Text>
            {displays.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  Nenhum monitor conectado ainda. Abra o link acima no computador e digite o código da mesa.
                </Text>
              </View>
            ) : (
              <View style={{ gap: spacing.xs }}>
                {displays.map((d) => {
                  const statusLabel =
                    d.status === 'approved'
                      ? 'Aprovado'
                      : d.status === 'revoked'
                        ? 'Revogado'
                        : 'Aguardando';
                  const tone =
                    d.status === 'approved'
                      ? 'player'
                      : d.status === 'revoked'
                        ? 'neutral'
                        : 'gm';
                  return (
                    <View key={d.id} style={styles.displayRow}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.displayName}>{d.device_label}</Text>
                        <Badge label={statusLabel} tone={tone} />
                      </View>
                      {d.status !== 'approved' ? (
                        <Pressable onPress={() => onApprove(d)} style={styles.approveBtn}>
                          <Check size={16} color={colors.textOnAccent} />
                          <Text style={styles.approveText}>Aprovar</Text>
                        </Pressable>
                      ) : (
                        <Pressable onPress={() => onRevoke(d)} style={styles.revokeBtn}>
                          <ShieldOff size={16} color={colors.dangerText} />
                          <Text style={styles.revokeText}>Revogar</Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.bgOverlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  title: { ...type.title, color: colors.textPrimary },
  closeBtn: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  codeCard: {
    backgroundColor: colors.bgBase,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
  },
  codeCaption: {
    ...type.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  codeValue: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 6,
    color: colors.accentPrimary,
  },
  codeActions: { flexDirection: 'row', gap: spacing.sm, width: '100%' },
  copyBtn: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    backgroundColor: colors.accentPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  copyBtnText: { ...type.bodyStrong, fontSize: 14, color: colors.textOnAccent },
  linkBtn: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgElevated,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  linkBtnText: { ...type.bodyStrong, fontSize: 14, color: colors.textPrimary },
  urlHint: { ...type.caption, color: colors.textMuted },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgBase,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
  },
  rowLabel: { ...type.bodyStrong, fontSize: 14, color: colors.textPrimary },
  rowSub: { ...type.caption, color: colors.textSecondary },
  sectionLabel: {
    ...type.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  emptyBox: {
    backgroundColor: colors.bgBase,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
  },
  emptyText: { ...type.caption, color: colors.textSecondary, lineHeight: 20 },
  displayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.bgBase,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
  },
  displayName: { ...type.bodyStrong, color: colors.textPrimary },
  approveBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSecondary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  approveText: { ...type.caption, fontSize: 13, fontWeight: '700', color: colors.textOnAccent },
  revokeBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSurface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  revokeText: { ...type.caption, fontSize: 13, fontWeight: '700', color: colors.dangerText },
});
