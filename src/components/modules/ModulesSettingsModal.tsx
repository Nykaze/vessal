import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Dices, ListOrdered, X } from 'lucide-react-native';
import { CampaignModules } from '../../types/domain';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

export function ModulesSettingsModal({
  visible,
  onClose,
  modules,
  onChange,
}: {
  visible: boolean;
  onClose: () => void;
  modules: CampaignModules;
  onChange: (next: CampaignModules) => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Módulos da campanha</Text>
            <Pressable onPress={onClose} accessibilityLabel="Fechar" style={styles.closeBtn}>
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: spacing.md }}>
            <Text style={styles.caption}>
              Ligue ou desligue recursos opcionais para manter a interface limpa durante a sessão.
            </Text>

            <View style={styles.row}>
              <View style={styles.rowLeft}>
                <Dices size={iconSize.md} color={colors.accentPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Rolagem compartilhada</Text>
                  <Text style={styles.hint}>Histórico curto sincronizado em tempo real.</Text>
                </View>
              </View>
              <Switch
                value={Boolean(modules.dice_roller)}
                onValueChange={(v) => onChange({ ...modules, dice_roller: v })}
                trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
              />
            </View>

            <View style={styles.row}>
              <View style={styles.rowLeft}>
                <ListOrdered size={iconSize.md} color={colors.accentPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Iniciativa</Text>
                  <Text style={styles.hint}>Ordem de turnos ligada às fichas da mesa.</Text>
                </View>
              </View>
              <Switch
                value={Boolean(modules.initiative)}
                onValueChange={(v) => onChange({ ...modules, initiative: v })}
                trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.bgOverlay,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    gap: spacing.md,
    maxWidth: 460,
    maxHeight: '90%',
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...type.title,
    color: colors.textPrimary,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    ...type.caption,
    color: colors.textSecondary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  label: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  hint: {
    ...type.caption,
    color: colors.textMuted,
  },
});
