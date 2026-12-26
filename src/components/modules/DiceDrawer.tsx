import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Dices, Lock, X } from 'lucide-react-native';
import { Campaign, DiceRollRecord, RpgSystem } from '../../types/domain';
import { rollDiceExpression } from '../../engine/dice';
import {
  listRecentDiceRolls,
  recordDiceRoll,
  subscribeDiceRolls,
} from '../../services/diceRolls';
import { Badge, Button, Card, Input } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

export function DiceDrawer({
  visible,
  onClose,
  campaign,
  system,
  currentUserId,
  isGm,
}: {
  visible: boolean;
  onClose: () => void;
  campaign: Campaign;
  system: RpgSystem | null;
  currentUserId: string;
  isGm: boolean;
}) {
  const [expression, setExpression] = useState('1d20');
  const [gmOnly, setGmOnly] = useState(false);
  const [rolls, setRolls] = useState<DiceRollRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [rolling, setRolling] = useState(false);

  const load = useCallback(async () => {
    const res = await listRecentDiceRolls(campaign.id, 20);
    if (!res.error) setRolls(res.data);
  }, [campaign.id]);

  useEffect(() => {
    if (!visible) return;
    load();
    const unsub = subscribeDiceRolls(campaign.id, load);
    return unsub;
  }, [visible, campaign.id, load]);

  const handleRoll = async (exprToRoll: string) => {
    setError(null);
    setRolling(true);
    try {
      const result = rollDiceExpression(exprToRoll, {});
      const res = await recordDiceRoll({
        campaignId: campaign.id,
        userId: currentUserId,
        result,
        gmOnly: isGm && gmOnly,
      });
      if (res.error) setError(res.error);
      else {
        if (isGm && gmOnly) setGmOnly(false);
        await load();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Expressão inválida.');
    } finally {
      setRolling(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Dices size={iconSize.md} color={colors.accentPrimary} />
              <Text style={styles.title}>Dados da mesa</Text>
            </View>
            <Pressable onPress={onClose} accessibilityLabel="Fechar" style={styles.closeBtn}>
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <FlatList
            data={rolls}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: spacing.xs, paddingBottom: spacing.lg }}
            ListHeaderComponent={
              <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
                <Card style={{ gap: spacing.sm }}>
                  <View style={styles.inputRow}>
                    <View style={{ flex: 1 }}>
                      <Input
                        placeholder="Ex.: 2d6 + 3, 4d6kh3"
                        value={expression}
                        onChangeText={setExpression}
                        autoCapitalize="none"
                        style={type.mono}
                      />
                    </View>
                    <Button
                      label="Rolar"
                      loading={rolling}
                      onPress={() => handleRoll(expression)}
                    />
                  </View>

                  <View style={styles.quickRow}>
                    {['1d20', '2d6', '1d100', '1d10', '1d8', '1d4'].map((die) => (
                      <Pressable
                        key={die}
                        onPress={() => handleRoll(die)}
                        style={styles.dieChip}
                      >
                        <Text style={styles.dieChipText}>{die}</Text>
                      </Pressable>
                    ))}
                  </View>

                  {system && system.schema_json.rollPresets.length > 0 ? (
                    <View style={styles.quickRow}>
                      {system.schema_json.rollPresets.map((p) => (
                        <Pressable
                          key={p.id}
                          onPress={() => setExpression(p.expression)}
                          style={styles.presetChip}
                        >
                          <Text style={styles.presetText}>{p.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}

                  {isGm ? (
                    <View style={{ gap: spacing.xs }}>
                      {gmOnly ? (
                        <View style={styles.secretActiveBanner} accessibilityRole="alert">
                          <Lock size={16} color={colors.white} />
                          <Text style={styles.secretActiveText}>
                            MODO SECRETO ATIVO — apenas o mestre verá a próxima rolagem (desliga ao rolar).
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.secretRow}>
                        <View style={styles.titleRow}>
                          <Lock size={15} color={gmOnly ? colors.dangerText : colors.gmBadgeText} />
                          <Text style={[styles.secretLabel, gmOnly && { color: colors.dangerText }]}>
                            Rolagem secreta do mestre
                          </Text>
                        </View>
                        <Switch
                          value={gmOnly}
                          onValueChange={setGmOnly}
                          trackColor={{ false: colors.bgBase, true: colors.dangerBg }}
                        />
                      </View>
                    </View>
                  ) : null}

                  {error ? <Text style={styles.errorText}>{error}</Text> : null}
                </Card>

                <Text style={styles.sectionHeading}>Histórico recente ({rolls.length})</Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.rollRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.rollMeta}>
                    <Text style={styles.rollExpr}>{item.expression}</Text>
                    {item.gm_only ? (
                      <Badge label="Só GM" tone="gm" icon={<Lock size={10} color={colors.gmBadgeText} />} />
                    ) : null}
                  </View>
                  <Text style={styles.rollDetail}>
                    {item.character_name ? `${item.character_name} · ` : ''}
                    {item.resolved_expression ||
                      (item.rolls_json ?? [])
                        .map((r) => `${r.sides ? `d${r.sides}` : 'dado'}: [${r.kept.join(', ')}]`)
                        .join(' · ')}
                  </Text>
                </View>
                <Text style={styles.rollTotal}>{item.total}</Text>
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
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  dieChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  dieChipText: {
    fontFamily: 'monospace',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  presetChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.gmBadgeBg,
    borderWidth: 1,
    borderColor: colors.gmBorder,
  },
  presetText: {
    ...type.caption,
    color: colors.gmBadgeText,
    fontWeight: '600',
  },
  secretRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
  },
  secretLabel: {
    ...type.caption,
    color: colors.gmBadgeText,
    fontWeight: '600',
  },
  secretActiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.dangerSurface,
    borderWidth: 1.5,
    borderColor: colors.dangerBorder,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  secretActiveText: {
    ...type.caption,
    color: colors.white,
    fontWeight: '700',
    flex: 1,
  },
  sectionHeading: {
    ...type.heading,
    color: colors.textPrimary,
  },
  rollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rollMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  rollExpr: {
    fontFamily: 'monospace',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  rollDetail: {
    ...type.caption,
    color: colors.textSecondary,
  },
  rollTotal: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.accentPrimary,
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    ...type.caption,
    color: colors.dangerText,
  },
});
