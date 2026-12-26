import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  AlertTriangle,
  ArrowLeftRight,
  EyeOff,
  MapPinPlus,
  Minus,
  Package,
  Plus,
  X,
} from 'lucide-react-native';
import {
  Campaign,
  CampaignItem,
  Character,
  CharacterVisibility,
  RpgSystem,
} from '../../types/domain';
import {
  createCampaignItem,
  listCampaignItems,
  spawnItemTokenOnBoard,
  subscribeCampaignItems,
  transferCampaignItem,
  updateCampaignItem,
} from '../../services/items';
import {
  ITEM_QTY_MAX,
  ITEM_QTY_MIN,
} from '../../engine/bounds';
import { AssetImage } from '../common/AssetImage';
import { ItemEditorModal } from './ItemEditorModal';
import { Badge, Button, Card } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';
import { formatCountPt, formatNumPt, formatUnitLabelPt } from '../../utils/pluralize';

export function CharacterInventoryCard({
  campaign,
  character,
  characters,
  system,
  currentUserId,
  isGm,
  evaluatedScope,
}: {
  campaign: Campaign;
  character: Character;
  characters: Character[];
  system: RpgSystem | null;
  currentUserId: string;
  isGm: boolean;
  evaluatedScope: Record<string, number>;
}) {
  const [allItems, setAllItems] = useState<CampaignItem[]>([]);
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<CampaignItem | null>(null);
  const [transferringItem, setTransferringItem] = useState<CampaignItem | null>(null);

  const inventoryConfig = system?.schema_json.inventoryConfig;
  const weightLabel = inventoryConfig?.weightLabel ?? 'Peso / Espaços';
  const capacityFieldId = inventoryConfig?.capacityFieldId;
  const overloadLabel = inventoryConfig?.overloadLabel ?? 'Sobrecarga';
  const categoryLimitFields = inventoryConfig?.categoryLimitFields ?? [];

  const canEditCharacter =
    isGm || (character.owner_id === currentUserId && character.type === 'pc');

  const load = useCallback(async () => {
    const res = await listCampaignItems(campaign.id);
    if (!res.error) setAllItems(res.data);
  }, [campaign.id]);

  useEffect(() => {
    load();
    return subscribeCampaignItems(campaign.id, () => load());
  }, [campaign.id, load]);

  const items = useMemo(
    () => allItems.filter((it) => it.owner_character_id === character.id),
    [allItems, character.id]
  );

  const usedLoad = useMemo(
    () =>
      Math.round(items.reduce((acc, it) => acc + it.quantity * it.weight, 0) * 100) / 100,
    [items]
  );

  const capacity = capacityFieldId ? Number(evaluatedScope[capacityFieldId] ?? 0) : 0;
  const hasCapacity = Boolean(capacityFieldId) && Number.isFinite(capacity) && capacity > 0;
  const isOverloaded = hasCapacity && usedLoad > capacity;
  const loadRatio = hasCapacity ? Math.min(1, Math.max(0, usedLoad / capacity)) : 0;

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const it of items) {
      const cat = it.category.trim();
      if (!cat) continue;
      counts[cat] = (counts[cat] ?? 0) + it.quantity;
    }
    return counts;
  }, [items]);

  const canModifyItem = (it: CampaignItem) => {
    if (isGm) return true;
    if (it.visibility === 'gm_only') return false;
    return it.created_by === currentUserId || character.owner_id === currentUserId;
  };

  const handleSaveItem = async (payload: {
    name: string;
    category: string;
    quantity: number;
    weight: number;
    description: string;
    image_asset_id: string | null;
    visibility: CharacterVisibility;
    owner_character_id: string | null;
    extra_json: Record<string, unknown>;
  }) => {
    if (editingItem) {
      const res = await updateCampaignItem(editingItem.id, payload);
      if (res.error) Alert.alert('Erro', res.error);
      else if (res.data) {
        setAllItems((prev) => prev.map((it) => (it.id === res.data!.id ? res.data! : it)));
        setEditorVisible(false);
        setEditingItem(null);
      }
    } else {
      const res = await createCampaignItem({
        ...payload,
        campaign_id: campaign.id,
        created_by: currentUserId,
      });
      if (res.error) Alert.alert('Erro', res.error);
      else if (res.data) {
        setAllItems((prev) => [res.data!, ...prev]);
        setEditorVisible(false);
      }
    }
  };

  const handleStepQty = async (it: CampaignItem, delta: number) => {
    const nextQty = Math.min(
      ITEM_QTY_MAX,
      Math.max(ITEM_QTY_MIN, Math.round((it.quantity + delta) * 100) / 100)
    );
    if (nextQty === it.quantity) return;
    setAllItems((prev) =>
      prev.map((row) => (row.id === it.id ? { ...row, quantity: nextQty } : row))
    );
    const res = await updateCampaignItem(it.id, { quantity: nextQty });
    if (res.error) {
      Alert.alert('Erro', res.error);
      load();
    } else if (res.data) {
      setAllItems((prev) => prev.map((row) => (row.id === it.id ? res.data! : row)));
    }
  };

  const handleTransfer = async (toCharacterId: string | null) => {
    if (!transferringItem) return;
    const res = await transferCampaignItem(transferringItem.id, toCharacterId);
    setTransferringItem(null);
    if (res.error) Alert.alert('Erro ao transferir', res.error);
    else if (res.data) {
      setAllItems((prev) => prev.map((x) => (x.id === res.data!.id ? res.data! : x)));
    }
  };

  const handleSpawnToken = async (it: CampaignItem) => {
    const res = await spawnItemTokenOnBoard(it, campaign, currentUserId);
    if (res.error) Alert.alert('Erro', res.error);
    else {
      Alert.alert(
        'Token enviado',
        `"${it.name}" foi colocado no quadro "${res.sceneName}"${
          it.visibility === 'gm_only' ? ' (camada GM)' : ''
        }.`
      );
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Package size={18} color={colors.accentPrimary} />
          <Text style={styles.title}>Inventário</Text>
          <Badge label={formatCountPt(items.length, 'item', 'itens')} tone="neutral" />
        </View>
        {canEditCharacter ? (
          <Button
            label="Adicionar item"
            variant="secondary"
            onPress={() => {
              setEditingItem(null);
              setEditorVisible(true);
            }}
            icon={<Plus size={iconSize.sm} color={colors.textPrimary} />}
          />
        ) : null}
      </View>

      <View style={styles.loadBox}>
        <View style={styles.loadHeader}>
          <Text style={styles.loadLabel}>{weightLabel}</Text>
          <Text style={[styles.loadValue, isOverloaded && styles.loadValueDanger]}>
            {hasCapacity
              ? `${formatNumPt(usedLoad)} / ${formatNumPt(capacity)} ${formatUnitLabelPt(capacity, weightLabel)}`
              : `${formatNumPt(usedLoad)} ${formatUnitLabelPt(usedLoad, weightLabel)}`}
          </Text>
        </View>
        {hasCapacity ? (
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(loadRatio * 100)}%` },
                isOverloaded && styles.progressFillDanger,
              ]}
            />
          </View>
        ) : null}
      </View>

      {isOverloaded ? (
        <View style={styles.overloadBanner} accessibilityRole="alert">
          <AlertTriangle size={18} color={colors.dangerText} />
          <Text style={styles.overloadText}>
            {`${overloadLabel}: ${formatNumPt(usedLoad)} / ${formatNumPt(capacity)} ${formatUnitLabelPt(capacity, weightLabel)}`}
          </Text>
        </View>
      ) : null}

      {categoryLimitFields.length > 0 ? (
        <View style={styles.catRow}>
          {categoryLimitFields.map((entry) => {
            const count = categoryCounts[entry.category] ?? 0;
            const limit = Number(evaluatedScope[entry.limitFieldId] ?? 0);
            const exceeded = count > limit;
            return (
              <View
                key={`${entry.category}-${entry.limitFieldId}`}
                style={[styles.catChip, exceeded && styles.catChipDanger]}
              >
                <Text style={[styles.catChipText, exceeded && styles.catChipTextDanger]}>
                  {`Cat. ${entry.category}: ${formatNumPt(count)}/${formatNumPt(limit)}`}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {items.length === 0 ? (
        <Text style={styles.emptyText}>
          Nenhum item vinculado a esta ficha. Use "Adicionar item" ou transfira na aba Itens.
        </Text>
      ) : (
        <View style={styles.list}>
          {items.map((it) => {
            const editable = canModifyItem(it);
            const totalWeight = it.quantity * it.weight;
            return (
              <View key={it.id} style={styles.itemRow}>
                <Pressable
                  disabled={!editable}
                  onPress={() => {
                    setEditingItem(it);
                    setEditorVisible(true);
                  }}
                  style={styles.itemTop}
                >
                  <AssetImage
                    assetId={it.image_asset_id}
                    thumb
                    style={styles.itemImg}
                    fallback={<Package size={18} color={colors.textMuted} />}
                  />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {it.name}
                    </Text>
                    <View style={styles.badgeRow}>
                      {it.category ? <Badge label={`Cat. ${it.category}`} tone="neutral" /> : null}
                      <Badge
                        label={`${formatNumPt(it.quantity)} × ${formatNumPt(it.weight)} = ${formatNumPt(totalWeight)} ${formatUnitLabelPt(totalWeight, weightLabel).toLowerCase()}`}
                        tone="accent"
                      />
                      {it.visibility === 'gm_only' ? (
                        <Badge
                          label="Só GM"
                          tone="gm"
                          icon={<EyeOff size={11} color={colors.gmBadgeText} />}
                        />
                      ) : null}
                    </View>
                  </View>
                </Pressable>

                {editable ? (
                  <View style={styles.itemActions}>
                    <View style={styles.stepper}>
                      <Pressable
                        disabled={it.quantity <= ITEM_QTY_MIN}
                        onPress={() => handleStepQty(it, -1)}
                        style={[styles.stepBtn, it.quantity <= ITEM_QTY_MIN && { opacity: 0.35 }]}
                        accessibilityLabel={`Diminuir quantidade de ${it.name}`}
                      >
                        <Minus size={14} color={colors.textPrimary} />
                      </Pressable>
                      <Text style={styles.stepValue}>{formatNumPt(it.quantity)}</Text>
                      <Pressable
                        disabled={it.quantity >= ITEM_QTY_MAX}
                        onPress={() => handleStepQty(it, 1)}
                        style={[styles.stepBtn, it.quantity >= ITEM_QTY_MAX && { opacity: 0.35 }]}
                        accessibilityLabel={`Aumentar quantidade de ${it.name}`}
                      >
                        <Plus size={14} color={colors.textPrimary} />
                      </Pressable>
                    </View>
                    <Pressable
                      onPress={() => setTransferringItem(it)}
                      style={styles.actionBtn}
                      accessibilityLabel={`Transferir ${it.name}`}
                    >
                      <ArrowLeftRight size={14} color={colors.accentSecondary} />
                      <Text style={styles.actionText}>Transferir</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleSpawnToken(it)}
                      style={styles.actionBtn}
                      accessibilityLabel={`Enviar ${it.name} como token`}
                    >
                      <MapPinPlus size={14} color={colors.accentPrimary} />
                      <Text style={styles.actionText}>Token</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <ItemEditorModal
        visible={editorVisible}
        item={editingItem}
        campaignId={campaign.id}
        currentUserId={currentUserId}
        isGm={isGm}
        characters={characters}
        inventoryConfig={inventoryConfig}
        defaultOwnerCharacterId={character.id}
        onClose={() => {
          setEditorVisible(false);
          setEditingItem(null);
        }}
        onSave={handleSaveItem}
      />

      <Modal
        visible={transferringItem !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setTransferringItem(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {`Transferir "${transferringItem?.name ?? ''}"`}
              </Text>
              <Pressable
                onPress={() => setTransferringItem(null)}
                style={styles.closeBtn}
                accessibilityLabel="Fechar"
              >
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ gap: spacing.xs }}>
              <Pressable onPress={() => handleTransfer(null)} style={styles.pickRow}>
                <Text style={styles.pickText}>Sem dono (banco da mesa)</Text>
              </Pressable>
              {characters
                .filter((c) => isGm || c.visibility !== 'gm_only')
                .map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => handleTransfer(c.id)}
                    style={[
                      styles.pickRow,
                      c.id === character.id && styles.pickRowCurrent,
                    ]}
                  >
                    <Text style={styles.pickText}>{c.name}</Text>
                    <Badge
                      label={c.type === 'pc' ? 'Jogador' : c.type === 'npc' ? 'NPC' : 'Monstro'}
                      tone={c.type === 'pc' ? 'player' : 'gm'}
                    />
                  </Pressable>
                ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    ...type.heading,
    color: colors.textPrimary,
  },
  loadBox: {
    gap: 6,
  },
  loadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loadLabel: {
    ...type.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  loadValue: {
    ...type.bodyStrong,
    color: colors.accentSecondary,
  },
  loadValueDanger: {
    color: colors.dangerText,
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accentSecondary,
  },
  progressFillDanger: {
    backgroundColor: colors.dangerBg,
  },
  overloadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSurface,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  overloadText: {
    ...type.caption,
    color: colors.dangerText,
    fontWeight: '700',
    flex: 1,
  },
  catRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  catChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  catChipDanger: {
    backgroundColor: colors.dangerSurface,
    borderColor: colors.dangerBorder,
  },
  catChipText: {
    ...type.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  catChipTextDanger: {
    color: colors.dangerText,
  },
  emptyText: {
    ...type.caption,
    color: colors.textMuted,
  },
  list: {
    gap: spacing.sm,
  },
  itemRow: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  itemImg: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  itemActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    overflow: 'hidden',
  },
  stepBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    minWidth: 26,
    textAlign: 'center',
    ...type.caption,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  actionBtn: {
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionText: {
    ...type.caption,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.bgOverlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  modalTitle: {
    ...type.heading,
    color: colors.textPrimary,
    flex: 1,
  },
  closeBtn: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgBase,
  },
  pickRowCurrent: {
    borderColor: colors.accentPrimary,
  },
  pickText: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
});
