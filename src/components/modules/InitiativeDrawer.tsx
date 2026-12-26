import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ChevronRight,
  ListOrdered,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import { Campaign, Character, InitiativeEntry } from '../../types/domain';
import { listCampaignCharacters } from '../../services/characters';
import {
  addInitiativeEntry,
  advanceInitiativeTurn,
  clearInitiative,
  deleteInitiativeEntry,
  listInitiativeEntries,
  subscribeInitiative,
} from '../../services/initiative';
import {
  INITIATIVE_MAX,
  INITIATIVE_MIN,
  clampNumberWithNotice,
} from '../../engine/bounds';
import { resolveUniqueInitiativeLabel } from '../../engine/initiative';
import { Badge, Button, Card, Input } from '../../ui/primitives';
import { confirmDestructive } from '../../utils/confirm';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

export function InitiativeDrawer({
  visible,
  onClose,
  campaign,
  isGm,
}: {
  visible: boolean;
  onClose: () => void;
  campaign: Campaign;
  isGm: boolean;
}) {
  const [entries, setEntries] = useState<InitiativeEntry[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [formWarning, setFormWarning] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [eRes, cRes] = await Promise.all([
      listInitiativeEntries(campaign.id),
      listCampaignCharacters(campaign.id),
    ]);
    if (!eRes.error) setEntries(eRes.data);
    if (!cRes.error) setCharacters(cRes.data);
  }, [campaign.id]);

  useEffect(() => {
    if (!visible) return;
    load();
    const unsub = subscribeInitiative(campaign.id, load);
    return unsub;
  }, [visible, campaign.id, load]);

  const currentRound = entries[0]?.round_number ?? 1;

  const handleAddCustom = async () => {
    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setFormWarning('Informe um nome antes de adicionar à iniciativa.');
      return;
    }
    if (!value.trim()) {
      setFormWarning('Informe o valor de iniciativa (-50 a 200).');
      return;
    }
    const rawVal = Number.parseFloat(value.replace(',', '.'));
    const checked = clampNumberWithNotice(
      Number.isFinite(rawVal) ? rawVal : NaN,
      INITIATIVE_MIN,
      INITIATIVE_MAX,
      'Iniciativa'
    );
    if (checked.clamped) {
      setValue(String(checked.value));
      setFormWarning(checked.warning);
      return;
    }
    setFormWarning(null);
    const uniqueLabel = resolveUniqueInitiativeLabel(
      cleanLabel,
      entries.map((e) => e.label)
    );
    await addInitiativeEntry({
      campaign_id: campaign.id,
      label: uniqueLabel,
      initiative_value: checked.value,
      gm_only: false,
      round_number: currentRound,
    });
    setLabel('');
    setValue('');
    await load();
  };

  const handleAddChar = async (c: Character) => {
    setFormWarning(null);
    const roll = 1 + Math.floor(Math.random() * 20);
    const uniqueLabel = resolveUniqueInitiativeLabel(
      c.name,
      entries.map((e) => e.label)
    );
    await addInitiativeEntry({
      campaign_id: campaign.id,
      character_id: c.id,
      label: uniqueLabel,
      initiative_value: roll,
      gm_only: c.visibility === 'gm_only',
      round_number: currentRound,
    });
    setValue('');
    await load();
  };

  const handleNext = async () => {
    await advanceInitiativeTurn(entries);
    await load();
  };

  const handleClear = () => {
    confirmDestructive({
      title: 'Limpar iniciativa',
      message: 'Toda a ordem de turnos atual será apagada para a mesa. Deseja continuar?',
      confirmLabel: 'Limpar tudo',
      onConfirm: async () => {
        await clearInitiative(campaign.id);
        await load();
      },
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <ListOrdered size={iconSize.md} color={colors.accentPrimary} />
              <Text style={styles.title}>Iniciativa</Text>
              <Badge label={`Rodada ${currentRound}`} tone="accent" />
            </View>
            <Pressable onPress={onClose} accessibilityLabel="Fechar" style={styles.closeBtn}>
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <FlatList
            data={entries}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: spacing.xs, paddingBottom: spacing.lg }}
            ListHeaderComponent={
              isGm ? (
                <Card style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
                  <View style={styles.formRow}>
                    <View style={{ flex: 2 }}>
                      <Input
                        placeholder="Nome"
                        value={label}
                        onChangeText={setLabel}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input
                        placeholder="Valor"
                        keyboardType="numeric"
                        value={value}
                        onChangeText={setValue}
                      />
                    </View>
                    <Button label="Adicionar" onPress={handleAddCustom} />
                  </View>
                  {formWarning ? <Text style={styles.warningText}>{formWarning}</Text> : null}
                  {characters.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
                      {characters.map((c) => (
                        <Pressable key={c.id} onPress={() => handleAddChar(c)} style={styles.charChip}>
                          <Plus size={13} color={colors.accentPrimary} />
                          <Text style={styles.charChipText}>{c.name}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : null}
                  <View style={styles.controlsRow}>
                    <Button
                      label="Próximo turno"
                      onPress={handleNext}
                      disabled={entries.length === 0}
                      style={{ flex: 1 }}
                      icon={<ChevronRight size={iconSize.sm} color={colors.textOnAccent} />}
                    />
                    <Button
                      label="Limpar"
                      variant="secondary"
                      onPress={handleClear}
                      disabled={entries.length === 0}
                    />
                  </View>
                </Card>
              ) : undefined
            }
            renderItem={({ item }) => (
              <View style={[styles.entryRow, item.is_active_turn && styles.entryActive]}>
                <Text style={styles.initValue}>{item.initiative_value}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.entryLabel}>{item.label}</Text>
                  <View style={styles.badgeRow}>
                    {item.is_active_turn ? <Badge label="Turno ativo" tone="accent" /> : null}
                    {item.gm_only ? (
                      <Badge label="Só GM" tone="gm" icon={<Lock size={10} color={colors.gmBadgeText} />} />
                    ) : null}
                  </View>
                </View>
                {isGm ? (
                  <Pressable
                    onPress={async () => {
                      await deleteInitiativeEntry(item.id);
                      load();
                    }}
                    style={styles.removeBtn}
                  >
                    <Trash2 size={16} color={colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>
            )}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.bgOverlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bgBase,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    maxHeight: '88%',
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: {
    ...type.title,
    color: colors.textPrimary,
  },
  closeBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  charChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.gmBorder,
    backgroundColor: colors.gmBadgeBg,
  },
  charChipText: {
    ...type.caption,
    color: colors.gmBadgeText,
    fontWeight: '600',
  },
  controlsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  entryActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#262015',
  },
  initValue: {
    width: 44,
    fontSize: 22,
    fontWeight: '700',
    color: colors.accentPrimary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  entryLabel: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  removeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningText: {
    ...type.caption,
    color: colors.warningText,
    lineHeight: 16,
  },
});
