import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ArrowLeftRight,
  EyeOff,
  MapPinPlus,
  Package,
  Pencil,
  Plus,
  Trash2,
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
  deleteCampaignItem,
  listCampaignItems,
  spawnItemTokenOnBoard,
  subscribeCampaignItems,
  transferCampaignItem,
  updateCampaignItem,
} from '../../services/items';
import { listCampaignCharacters } from '../../services/characters';
import { AssetImage } from '../../components/common/AssetImage';
import { ItemEditorModal } from '../../components/items/ItemEditorModal';
import { Badge, Button, EmptyState, Input } from '../../ui/primitives';
import { confirmDestructive } from '../../utils/confirm';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';
import { formatNumPt, formatUnitLabelPt } from '../../utils/pluralize';

export function ItemsTab({
  campaign,
  system,
  currentUserId,
  isGm,
}: {
  campaign: Campaign;
  system: RpgSystem | null;
  currentUserId: string;
  isGm: boolean;
}) {
  const [items, setItems] = useState<CampaignItem[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<CampaignItem | null>(null);
  const [transferringItem, setTransferringItem] = useState<CampaignItem | null>(null);

  const inventoryConfig = system?.schema_json.inventoryConfig;
  const weightLabel = inventoryConfig?.weightLabel ?? 'Peso / Espaços';

  const load = useCallback(async () => {
    setLoading(true);
    const [iRes, cRes] = await Promise.all([
      listCampaignItems(campaign.id),
      listCampaignCharacters(campaign.id),
    ]);
    setLoading(false);
    if (!iRes.error) setItems(iRes.data);
    if (!cRes.error) setCharacters(cRes.data);
  }, [campaign.id]);

  useEffect(() => {
    load();
    return subscribeCampaignItems(campaign.id, () => load());
  }, [campaign.id, load]);

  const charMap = useMemo(() => {
    const map: Record<string, Character> = {};
    for (const c of characters) map[c.id] = c;
    return map;
  }, [characters]);

  const ownedCharIds = useMemo(
    () => new Set(characters.filter((c) => c.owner_id === currentUserId).map((c) => c.id)),
    [characters, currentUserId]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(inventoryConfig?.categories ?? []);
    for (const it of items) if (it.category) set.add(it.category);
    return Array.from(set);
  }, [items, inventoryConfig]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (q && !it.name.toLowerCase().includes(q)) return false;
      if (categoryFilter !== 'all' && it.category !== categoryFilter) return false;
      if (ownerFilter === 'none' && it.owner_character_id !== null) return false;
      if (ownerFilter !== 'all' && ownerFilter !== 'none' && it.owner_character_id !== ownerFilter) {
        return false;
      }
      return true;
    });
  }, [items, query, categoryFilter, ownerFilter]);

  const canModify = (it: CampaignItem) => {
    if (isGm) return true;
    if (it.visibility === 'gm_only') return false;
    return it.created_by === currentUserId || (it.owner_character_id !== null && ownedCharIds.has(it.owner_character_id));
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
        setItems((prev) => prev.map((it) => (it.id === res.data!.id ? res.data! : it)));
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
        setItems((prev) => [res.data!, ...prev]);
        setEditorVisible(false);
      }
    }
  };

  const handleDelete = (it: CampaignItem) => {
    confirmDestructive({
      title: 'Excluir item',
      message: `Excluir o item "${it.name}"? Ele será removido do inventário e da mesa.`,
      onConfirm: async () => {
        const res = await deleteCampaignItem(it.id);
        if (res.error) Alert.alert('Erro', res.error);
        else setItems((prev) => prev.filter((x) => x.id !== it.id));
      },
    });
  };

  const handleTransfer = async (toCharacterId: string | null) => {
    if (!transferringItem) return;
    const res = await transferCampaignItem(transferringItem.id, toCharacterId);
    setTransferringItem(null);
    if (res.error) Alert.alert('Erro ao transferir', res.error);
    else if (res.data) {
      setItems((prev) => prev.map((x) => (x.id === res.data!.id ? res.data! : x)));
    }
  };

  const handleSpawnToken = async (it: CampaignItem) => {
    const res = await spawnItemTokenOnBoard(it, campaign, currentUserId);
    if (res.error) Alert.alert('Erro', res.error);
    else {
      Alert.alert(
        'Token enviado',
        `"${it.name}" foi colocado no quadro "${res.sceneName}"${it.visibility === 'gm_only' ? ' (camada GM)' : ''}.`
      );
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <Input
          placeholder="Buscar item por nome..."
          value={query}
          onChangeText={setQuery}
        />

        {categories.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipStrip}>
            <Pressable
              onPress={() => setCategoryFilter('all')}
              style={[styles.chip, categoryFilter === 'all' && styles.chipActive]}
            >
              <Text style={[styles.chipText, categoryFilter === 'all' && styles.chipTextActive]}>
                Todas categorias
              </Text>
            </Pressable>
            {categories.map((cat) => (
              <Pressable
                key={cat}
                onPress={() => setCategoryFilter(cat)}
                style={[styles.chip, categoryFilter === cat && styles.chipActive]}
              >
                <Text style={[styles.chipText, categoryFilter === cat && styles.chipTextActive]}>
                  {cat}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipStrip}>
          <Pressable
            onPress={() => setOwnerFilter('all')}
            style={[styles.chip, ownerFilter === 'all' && styles.chipActive]}
          >
            <Text style={[styles.chipText, ownerFilter === 'all' && styles.chipTextActive]}>Todos donos</Text>
          </Pressable>
          <Pressable
            onPress={() => setOwnerFilter('none')}
            style={[styles.chip, ownerFilter === 'none' && styles.chipActive]}
          >
            <Text style={[styles.chipText, ownerFilter === 'none' && styles.chipTextActive]}>Sem dono</Text>
          </Pressable>
          {characters.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setOwnerFilter(c.id)}
              style={[styles.chip, ownerFilter === c.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, ownerFilter === c.id && styles.chipTextActive]}>{c.name}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Button
          label="Novo item"
          onPress={() => {
            setEditingItem(null);
            setEditorVisible(true);
          }}
          icon={<Plus size={iconSize.sm} color={colors.textOnAccent} />}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(it) => it.id}
        contentContainerStyle={filtered.length === 0 ? styles.emptyWrap : styles.listContent}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accentPrimary} />}
        renderItem={({ item }) => {
          const owner = item.owner_character_id ? charMap[item.owner_character_id] : null;
          const totalWeight = item.quantity * item.weight;
          const editable = canModify(item);

          return (
            <View style={styles.itemCard}>
              <View style={styles.itemTop}>
                <AssetImage
                  assetId={item.image_asset_id}
                  thumb
                  style={styles.itemImg}
                  fallback={<Package size={20} color={colors.textMuted} />}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <View style={styles.badgeRow}>
                    {item.category ? <Badge label={item.category} tone="neutral" /> : null}
                    <Badge label={`Qtd ${item.quantity}`} tone="accent" />
                    <Badge label={`${formatNumPt(totalWeight)} ${formatUnitLabelPt(totalWeight, weightLabel).toLowerCase()}`} tone="neutral" />
                    {owner ? <Badge label={owner.name} tone="player" /> : <Badge label="Sem dono" tone="neutral" />}
                    {item.visibility === 'gm_only' ? (
                      <Badge label="Só GM" tone="gm" icon={<EyeOff size={11} color={colors.gmBadgeText} />} />
                    ) : item.visibility === 'owner' ? (
                      <Badge label="Só dono" tone="neutral" />
                    ) : null}
                  </View>
                </View>
              </View>

              {item.description ? <Text style={styles.itemDesc}>{item.description}</Text> : null}

              {item.last_transferred_by_name ? (
                <Text style={styles.transferMeta}>
                  Última transferência por {item.last_transferred_by_name}
                </Text>
              ) : null}

              <View style={styles.actionsRow}>
                {editable ? (
                  <>
                    <Pressable
                      onPress={() => {
                        setEditingItem(item);
                        setEditorVisible(true);
                      }}
                      style={styles.actionBtn}
                    >
                      <Pencil size={15} color={colors.textPrimary} />
                      <Text style={styles.actionText}>Editar</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setTransferringItem(item)}
                      style={styles.actionBtn}
                    >
                      <ArrowLeftRight size={15} color={colors.accentSecondary} />
                      <Text style={styles.actionText}>Transferir</Text>
                    </Pressable>
                    <Pressable onPress={() => handleSpawnToken(item)} style={styles.actionBtn}>
                      <MapPinPlus size={15} color={colors.accentPrimary} />
                      <Text style={styles.actionText}>Token</Text>
                    </Pressable>
                    <Pressable onPress={() => handleDelete(item)} style={styles.deleteBtn}>
                      <Trash2 size={15} color={colors.dangerText} />
                    </Pressable>
                  </>
                ) : (
                  <Text style={styles.caption}>Item público da mesa</Text>
                )}
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          !loading ? (
            <EmptyState
              icon={<Package size={iconSize.lg} color={colors.accentPrimary} />}
              title="Nenhum item encontrado"
              description="Cadastre equipamentos, pistas ou itens da mesa — funciona em qualquer sistema."
            />
          ) : undefined
        }
      />

      <ItemEditorModal
        visible={editorVisible}
        item={editingItem}
        campaignId={campaign.id}
        currentUserId={currentUserId}
        isGm={isGm}
        characters={characters}
        inventoryConfig={inventoryConfig}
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
              <Text style={styles.modalTitle}>Transferir "{transferringItem?.name}"</Text>
              <Pressable onPress={() => setTransferringItem(null)} style={styles.closeBtn}>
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
                  <Pressable key={c.id} onPress={() => handleTransfer(c.id)} style={styles.pickRow}>
                    <Text style={styles.pickText}>{c.name}</Text>
                    <Badge label={c.type === 'pc' ? 'Jogador' : c.type === 'npc' ? 'NPC' : 'Monstro'} tone={c.type === 'pc' ? 'player' : 'gm'} />
                  </Pressable>
                ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgBase },
  toolbar: {
    padding: spacing.md,
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  chipStrip: { flexDirection: 'row', gap: spacing.xs, paddingRight: spacing.sm },
  chip: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    justifyContent: 'center',
  },
  chipActive: { borderColor: colors.accentPrimary, backgroundColor: '#292216' },
  chipText: { ...type.caption, fontWeight: '600', color: colors.textSecondary },
  chipTextActive: { color: colors.accentPrimary },
  listContent: { padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xxl },
  emptyWrap: { flexGrow: 1, justifyContent: 'center' },
  itemCard: {
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemImg: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: { ...type.bodyStrong, color: colors.textPrimary },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  itemDesc: { ...type.caption, color: colors.textSecondary },
  transferMeta: { fontSize: 11, color: colors.textMuted, fontStyle: 'italic' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, alignItems: 'center' },
  actionBtn: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionText: { ...type.caption, fontWeight: '600', color: colors.textPrimary },
  deleteBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSurface,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
  },
  caption: { ...type.caption, color: colors.textMuted },
  modalBackdrop: { flex: 1, backgroundColor: colors.bgOverlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { ...type.heading, color: colors.textPrimary, flex: 1 },
  closeBtn: { width: touchTarget.minHeight, height: touchTarget.minHeight, alignItems: 'center', justifyContent: 'center' },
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
  pickText: { ...type.bodyStrong, color: colors.textPrimary },
});
