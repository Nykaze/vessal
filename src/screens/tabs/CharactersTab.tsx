import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BookOpen,
  EyeOff,
  Plus,
  Shield,
  Skull,
  User as UserIcon,
  X,
} from 'lucide-react-native';
import {
  Campaign,
  Character,
  CharacterType,
  CharacterVisibility,
  RpgSystem,
} from '../../types/domain';
import {
  createCharacter,
  listCampaignCharacters,
  subscribeCampaignCharacters,
} from '../../services/characters';
import { buildDefaultValues } from '../../engine/formula';
import { loadOfflineCache, saveOfflineCache } from '../../lib/offlineCache';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { CharacterSheet } from '../../components/characters/CharacterSheet';
import { CharacterInventoryCard } from '../../components/items/CharacterInventoryCard';
import { Badge, Button, EmptyState, Input } from '../../ui/primitives';
import { DirtyChangeCallback } from '../../utils/confirm';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

type FilterType = 'all' | CharacterType;

export function CharactersTab({
  campaign,
  system,
  currentUserId,
  isGm,
  renderAvatar,
  renderSheetAvatar,
  onDirtyChange,
}: {
  campaign: Campaign;
  system: RpgSystem | null;
  currentUserId: string;
  isGm: boolean;
  renderAvatar?: (character: Character) => React.ReactNode;
  renderSheetAvatar?: (character: Character, onUpdated: (c: Character) => void) => React.ReactNode;
  onDirtyChange?: DirtyChangeCallback;
}) {
  const { isTablet } = useBreakpoint();

  const [characters, setCharacters] = useState<Character[]>([]);
  const [filter, setFilter] = useState<FilterType>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<CharacterType>('pc');
  const [newVisibility, setNewVisibility] = useState<CharacterVisibility>('owner');
  const [creating, setCreating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const cacheKey = `chars_${campaign.id}`;
    const res = await listCampaignCharacters(campaign.id);
    setLoading(false);
    if (res.error) {
      const cached = await loadOfflineCache<Character[]>(cacheKey);
      if (cached) {
        setCharacters(cached.data);
        setError('Sem conexão — exibindo fichas em cache local (somente leitura).');
        return;
      }
      setError(res.error);
      return;
    }
    setCharacters(res.data);
    await saveOfflineCache(cacheKey, res.data);
  }, [campaign.id]);

  useEffect(() => {
    load();
    const unsub = subscribeCampaignCharacters(campaign.id, () => {
      load();
    });
    return unsub;
  }, [campaign.id, load]);

  const filtered = characters.filter((c) => (filter === 'all' ? true : c.type === filter));
  const selected = characters.find((c) => c.id === selectedId) ?? null;

  const handleCreate = async () => {
    setCreating(true);
    setModalError(null);
    const typeToUse: CharacterType = isGm ? newType : 'pc';
    const defaultValues = system ? buildDefaultValues(system.schema_json, typeToUse) : {};
    const visToUse: CharacterVisibility = isGm
      ? newVisibility
      : newVisibility === 'campaign'
        ? 'campaign'
        : 'owner';

    const res = await createCharacter({
      campaign_id: campaign.id,
      owner_id: currentUserId,
      name: newName,
      type: typeToUse,
      visibility: visToUse,
      values_json: defaultValues,
    });
    setCreating(false);
    if (res.error || !res.data) {
      setModalError(res.error ?? 'Erro ao criar ficha.');
      return;
    }
    setNewName('');
    setShowCreate(false);
    setCharacters((prev) => [res.data!, ...prev]);
    setSelectedId(res.data.id);
  };

  if (!isTablet && selected) {
    return (
      <CharacterSheet
        character={selected}
        system={system}
        currentUserId={currentUserId}
        isGm={isGm}
        onBack={() => setSelectedId(null)}
        onUpdated={(next) =>
          setCharacters((prev) => prev.map((c) => (c.id === next.id ? next : c)))
        }
        onDeleted={(id) => {
          setCharacters((prev) => prev.filter((c) => c.id !== id));
          setSelectedId(null);
        }}
        onDirtyChange={onDirtyChange}
        avatarSlot={renderSheetAvatar?.(selected, (next) =>
          setCharacters((prev) => prev.map((c) => (c.id === next.id ? next : c)))
        )}
        inventorySlot={(scope) => (
          <CharacterInventoryCard
            campaign={campaign}
            character={selected}
            characters={characters}
            system={system}
            currentUserId={currentUserId}
            isGm={isGm}
            evaluatedScope={scope}
          />
        )}
      />
    );
  }

  const filterChips: { id: FilterType; label: string }[] = [
    { id: 'all', label: 'Todas' },
    { id: 'pc', label: 'Jogadores' },
    ...(isGm
      ? [
          { id: 'npc' as FilterType, label: 'NPCs' },
          { id: 'monster' as FilterType, label: 'Monstros' },
        ]
      : []),
  ];

  const listPane = (
    <View style={isTablet ? styles.listPaneTablet : styles.listPanePhone}>
      <View style={styles.toolbar}>
        <View style={styles.filterRow}>
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setFilter(chip.id)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Button
          label="Nova ficha"
          onPress={() => {
            setModalError(null);
            setNewType('pc');
            setNewVisibility(isGm ? 'gm_only' : 'owner');
            setShowCreate(true);
          }}
          icon={<Plus size={iconSize.sm} color={colors.textOnAccent} />}
        />
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          filtered.length === 0 ? styles.emptyWrap : styles.listContent
        }
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={load}
            tintColor={colors.accentPrimary}
          />
        }
        renderItem={({ item }) => {
          const active = isTablet && item.id === selectedId;
          return (
            <Pressable
              onPress={() => setSelectedId(item.id)}
              style={[styles.charCard, active && styles.charCardActive]}
            >
              {renderAvatar ? (
                renderAvatar(item)
              ) : (
                <View style={styles.charAvatar}>
                  {item.type === 'monster' ? (
                    <Skull size={18} color={colors.gmBadgeText} />
                  ) : item.type === 'npc' ? (
                    <UserIcon size={18} color={colors.gmBadgeText} />
                  ) : (
                    <Shield size={18} color={colors.playerBadgeText} />
                  )}
                </View>
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.charName} numberOfLines={1}>
                  {item.name}
                </Text>
                <View style={styles.badgeRow}>
                  <Badge
                    label={
                      item.type === 'monster'
                        ? 'Monstro'
                        : item.type === 'npc'
                          ? 'NPC'
                          : 'PC'
                    }
                    tone={item.type === 'pc' ? 'player' : 'gm'}
                  />
                  {item.visibility === 'gm_only' ? (
                    <Badge
                      label="Só GM"
                      tone="gm"
                      icon={<EyeOff size={11} color={colors.gmBadgeText} />}
                    />
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          !loading ? (
            <EmptyState
              icon={<BookOpen size={iconSize.lg} color={colors.accentPrimary} />}
              title="Nenhuma ficha ainda"
              description={
                system
                  ? 'Crie sua primeira ficha usando o molde ativo da campanha.'
                  : 'Vincule um sistema na aba Sistema para fichas completas, ou crie uma ficha básica agora.'
              }
            />
          ) : undefined
        }
      />
    </View>
  );

  return (
    <View style={[styles.root, isTablet && styles.rootTablet]}>
      {listPane}
      {isTablet ? (
        <View style={styles.detailPaneTablet}>
          {selected ? (
            <CharacterSheet
              character={selected}
              system={system}
              currentUserId={currentUserId}
              isGm={isGm}
              onUpdated={(next) =>
                setCharacters((prev) => prev.map((c) => (c.id === next.id ? next : c)))
              }
              onDeleted={(id) => {
                setCharacters((prev) => prev.filter((c) => c.id !== id));
                setSelectedId(null);
              }}
              onDirtyChange={onDirtyChange}
              avatarSlot={renderSheetAvatar?.(selected, (next) =>
                setCharacters((prev) => prev.map((c) => (c.id === next.id ? next : c)))
              )}
              inventorySlot={(scope) => (
                <CharacterInventoryCard
                  campaign={campaign}
                  character={selected}
                  characters={characters}
                  system={system}
                  currentUserId={currentUserId}
                  isGm={isGm}
                  evaluatedScope={scope}
                />
              )}
            />
          ) : (
            <EmptyState
              icon={<BookOpen size={iconSize.lg} color={colors.textMuted} />}
              title="Selecione uma ficha"
              description="Escolha um personagem, NPC ou monstro na lista ao lado."
            />
          )}
        </View>
      ) : null}

      <Modal
        visible={showCreate}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCreate(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nova ficha</Text>
              <Pressable
                onPress={() => setShowCreate(false)}
                accessibilityLabel="Fechar"
                style={styles.closeBtn}
              >
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <Input
              label="Nome"
              placeholder="Ex.: Elena, Gangue do Porto, Krampus"
              value={newName}
              onChangeText={setNewName}
              maxLength={80}
            />
            {isGm ? (
              <>
                <Text style={styles.subLabel}>Tipo</Text>
                <View style={styles.filterRow}>
                  {(['pc', 'npc', 'monster'] as CharacterType[]).map((t) => {
                    const active = newType === t;
                    return (
                      <Pressable
                        key={t}
                        onPress={() => {
                          setNewType(t);
                          if (t !== 'pc') setNewVisibility('gm_only');
                        }}
                        style={[styles.filterChip, active && styles.filterChipActive]}
                      >
                        <Text style={[styles.filterText, active && styles.filterTextActive]}>
                          {t === 'pc' ? 'Jogador' : t === 'npc' ? 'NPC' : 'Monstro'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            <Text style={styles.subLabel}>Visibilidade</Text>
            <View style={styles.filterRow}>
              {(isGm
                ? (['gm_only', 'owner', 'campaign'] as CharacterVisibility[])
                : (['owner', 'campaign'] as CharacterVisibility[])
              ).map((v) => {
                const active = newVisibility === v;
                return (
                  <Pressable
                    key={v}
                    onPress={() => setNewVisibility(v)}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text style={[styles.filterText, active && styles.filterTextActive]}>
                      {v === 'gm_only'
                        ? 'Só GM'
                        : v === 'owner'
                          ? 'Dono + GM'
                          : 'Campanha'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {modalError ? <Text style={styles.errorText}>{modalError}</Text> : null}
            <Button label="Criar ficha" loading={creating} onPress={handleCreate} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  rootTablet: {
    flexDirection: 'row',
  },
  listPanePhone: {
    flex: 1,
  },
  listPaneTablet: {
    width: 320,
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
  },
  detailPaneTablet: {
    flex: 1,
  },
  toolbar: {
    padding: spacing.md,
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  filterChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
  },
  filterChipActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#292216',
  },
  filterText: {
    ...type.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  filterTextActive: {
    color: colors.accentPrimary,
  },
  listContent: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  emptyWrap: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  charCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  charCardActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#20242A',
  },
  charAvatar: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charName: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  errorText: {
    ...type.caption,
    color: colors.dangerText,
    paddingHorizontal: spacing.md,
  },
  subLabel: {
    ...type.caption,
    color: colors.textSecondary,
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
  },
  modalTitle: {
    ...type.title,
    color: colors.textPrimary,
  },
  closeBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
