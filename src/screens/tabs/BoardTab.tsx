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
  ChevronDown,
  ChevronUp,
  CloudFog,
  Eraser,
  Eye,
  EyeOff,
  Grid,
  Hand,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Ruler,
  Trash2,
  Type as TypeIcon,
  X,
} from 'lucide-react-native';
import {
  Campaign,
  Character,
  Scene,
  SceneElement,
  SceneLayer,
} from '../../types/domain';
import {
  createScene,
  createSceneElement,
  deleteSceneElement,
  listCampaignScenes,
  listSceneElements,
  moveSceneElement,
  subscribeSceneElements,
  updateScene,
} from '../../services/scenes';
import { listCampaignCharacters } from '../../services/characters';
import { getAssetMeta, pickAndUploadImage } from '../../services/media';
import { getSignedAssetUrl } from '../../services/signedUrlCache';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { loadOfflineCache, saveOfflineCache } from '../../lib/offlineCache';
import { BoardTool, TabletopCanvas } from '../../components/board/TabletopCanvas';
import { Badge, Button, EmptyState, Input } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

export function BoardTab({
  campaign,
  currentUserId,
  isGm,
}: {
  campaign: Campaign;
  currentUserId: string;
  isGm: boolean;
}) {
  const { isTablet } = useBreakpoint();

  const [scenes, setScenes] = useState<Scene[]>([]);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(campaign.active_scene_id);
  const [elements, setElements] = useState<SceneElement[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [mapUrl, setMapUrl] = useState<string | null>(null);
  const [tokenUrls, setTokenUrls] = useState<Record<string, string>>({});

  const [tool, setTool] = useState<BoardTool>('select');
  const [layer, setLayer] = useState<SceneLayer>('shared');
  const [toolbarOpen, setToolbarOpen] = useState(true);
  const [selectedEl, setSelectedEl] = useState<SceneElement | null>(null);

  const [showNewScene, setShowNewScene] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');
  const [showAddToken, setShowAddToken] = useState(false);
  const [customTokenLabel, setCustomTokenLabel] = useState('');
  const [textModalPos, setTextModalPos] = useState<{ x: number; y: number } | null>(null);
  const [textInput, setTextInput] = useState('');
  const [uploadingMap, setUploadingMap] = useState(false);

  const activeScene = scenes.find((s) => s.id === activeSceneId) ?? scenes[0] ?? null;

  const ownedCharacterIds = useMemo(
    () => new Set(characters.filter((c) => c.owner_id === currentUserId).map((c) => c.id)),
    [characters, currentUserId]
  );

  const loadScenesAndChars = useCallback(async () => {
    const [sRes, cRes] = await Promise.all([
      listCampaignScenes(campaign.id),
      listCampaignCharacters(campaign.id),
    ]);
    if (!sRes.error) {
      setScenes(sRes.data);
      await saveOfflineCache(`scenes_${campaign.id}`, sRes.data);
      setActiveSceneId((prev) => {
        if (prev && sRes.data.some((s) => s.id === prev)) return prev;
        return campaign.active_scene_id ?? sRes.data[0]?.id ?? null;
      });
    } else {
      const cached = await loadOfflineCache<Scene[]>(`scenes_${campaign.id}`);
      if (cached && cached.data.length > 0) {
        setScenes(cached.data);
        setActiveSceneId((prev) => prev ?? cached.data[0]?.id ?? null);
      }
    }
    if (!cRes.error) setCharacters(cRes.data);
  }, [campaign.id, campaign.active_scene_id]);

  const loadElements = useCallback(async (sceneId: string) => {
    const res = await listSceneElements(sceneId);
    if (!res.error) {
      setElements(res.data);
      await saveOfflineCache(`scene_el_${sceneId}`, res.data);
    } else {
      const cached = await loadOfflineCache<SceneElement[]>(`scene_el_${sceneId}`);
      if (cached) setElements(cached.data);
    }
  }, []);

  useEffect(() => {
    loadScenesAndChars();
  }, [loadScenesAndChars]);

  useEffect(() => {
    if (!activeScene) {
      setElements([]);
      setMapUrl(null);
      return;
    }
    loadElements(activeScene.id);
    const unsub = subscribeSceneElements(activeScene.id, () => loadElements(activeScene.id));
    return unsub;
  }, [activeScene?.id, loadElements]);

  // Resolve URL assinada do mapa
  useEffect(() => {
    let alive = true;
    const resolveMap = async () => {
      if (!activeScene?.map_asset_id) {
        if (alive) setMapUrl(null);
        return;
      }
      const meta = await getAssetMeta(activeScene.map_asset_id);
      if (!meta || !alive) return;
      const signed = await getSignedAssetUrl(meta.storage_path);
      if (alive) setMapUrl(signed);
    };
    resolveMap();
    return () => {
      alive = false;
    };
  }, [activeScene?.map_asset_id]);

  // Resolve miniaturas dos personagens vinculados aos tokens
  useEffect(() => {
    let alive = true;
    const resolveThumbs = async () => {
      const next: Record<string, string> = {};
      for (const c of characters) {
        if (!c.avatar_asset_id) continue;
        const meta = await getAssetMeta(c.avatar_asset_id);
        if (!meta) continue;
        const signed = await getSignedAssetUrl(meta.thumb_path ?? meta.storage_path);
        if (signed) next[c.id] = signed;
      }
      if (alive) setTokenUrls(next);
    };
    resolveThumbs();
    return () => {
      alive = false;
    };
  }, [characters]);

  const handleCreateScene = async () => {
    const res = await createScene({
      campaign_id: campaign.id,
      name: newSceneName || `Cena ${scenes.length + 1}`,
    });
    if (res.error || !res.data) {
      Alert.alert('Erro', res.error ?? 'Falha ao criar cena.');
      return;
    }
    setScenes((prev) => [...prev, res.data!]);
    setActiveSceneId(res.data.id);
    setNewSceneName('');
    setShowNewScene(false);
  };

  const handleUploadMap = async () => {
    if (!activeScene || !isGm) return;
    setUploadingMap(true);
    const up = await pickAndUploadImage({
      ownerId: currentUserId,
      campaignId: campaign.id,
      kind: 'map',
      visibility: 'campaign',
    });
    setUploadingMap(false);
    if (up.error) {
      Alert.alert('Erro no mapa', up.error);
      return;
    }
    if (!up.asset) return;
    const updated = await updateScene(activeScene.id, { map_asset_id: up.asset.id });
    if (updated.data) {
      setScenes((prev) => prev.map((s) => (s.id === updated.data!.id ? updated.data! : s)));
    }
  };

  const handleToggleGrid = async () => {
    if (!activeScene || !isGm) return;
    const res = await updateScene(activeScene.id, {
      grid_enabled: !activeScene.grid_enabled,
    });
    if (res.data) {
      setScenes((prev) => prev.map((s) => (s.id === res.data!.id ? res.data! : s)));
    }
  };

  const handleAddToken = async (character?: Character) => {
    if (!activeScene) return;
    const tokenLayer: SceneLayer = isGm ? layer : 'shared';
    const res = await createSceneElement({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      type: 'token',
      layer: tokenLayer,
      owner_id: currentUserId,
      character_id: character?.id ?? null,
      x: 192,
      y: 192,
      width: 56,
      height: 56,
      z_index: 20,
      data_json: {
        label: character?.name ?? (customTokenLabel.trim() || 'Token'),
        color:
          character?.type === 'monster'
            ? '#B83B3B'
            : character?.type === 'npc'
              ? '#C99A45'
              : '#4FA997',
      },
    });
    if (res.data) {
      setElements((prev) => [...prev, res.data!]);
      setCustomTokenLabel('');
      setShowAddToken(false);
    }
  };

  const handleMoveTokenCommit = async (el: SceneElement, x: number, y: number) => {
    // Movimento otimista imediato local
    setElements((prev) => prev.map((item) => (item.id === el.id ? { ...item, x, y } : item)));
    const res = await moveSceneElement(el.id, el.version, x, y);
    if (res.data) {
      setElements((prev) => prev.map((item) => (item.id === el.id ? res.data! : item)));
    }
  };

  const handleCreateStroke = async (points: { x: number; y: number }[], color: string) => {
    if (!activeScene) return;
    const res = await createSceneElement({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      type: 'stroke',
      layer: isGm ? layer : 'shared',
      owner_id: currentUserId,
      x: points[0].x,
      y: points[0].y,
      z_index: 5,
      data_json: { points, color, strokeWidth: 4 },
    });
    if (res.data) setElements((prev) => [...prev, res.data!]);
  };

  const handleCreateFogRect = async (
    type: 'fog_add' | 'fog_cut',
    x: number,
    y: number,
    w: number,
    h: number
  ) => {
    if (!activeScene || !isGm) return;
    const res = await createSceneElement({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      type,
      layer: 'shared',
      owner_id: currentUserId,
      x,
      y,
      width: w,
      height: h,
      z_index: type === 'fog_add' ? 50 : 51,
      data_json: {},
    });
    if (res.data) setElements((prev) => [...prev, res.data!]);
  };

  const handleConfirmText = async () => {
    if (!activeScene || !textModalPos || !textInput.trim()) {
      setTextModalPos(null);
      return;
    }
    const res = await createSceneElement({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      type: 'text',
      layer: isGm ? layer : 'shared',
      owner_id: currentUserId,
      x: textModalPos.x,
      y: textModalPos.y,
      z_index: 12,
      data_json: { text: textInput.trim(), color: isGm && layer === 'gm' ? '#E6BE6A' : '#EDF1F5' },
    });
    if (res.data) setElements((prev) => [...prev, res.data!]);
    setTextInput('');
    setTextModalPos(null);
  };

  const handleDeleteSelected = async () => {
    if (!selectedEl) return;
    const res = await deleteSceneElement(selectedEl.id);
    if (!res.error) {
      setElements((prev) => prev.filter((e) => e.id !== selectedEl.id));
      setSelectedEl(null);
    }
  };

  const newSceneModal = (
    <Modal visible={showNewScene} transparent animationType="slide" onRequestClose={() => setShowNewScene(false)}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Nova cena</Text>
            <Pressable onPress={() => setShowNewScene(false)} style={styles.closeBtn}>
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>
          <Input
            label="Nome da cena"
            placeholder="Ex.: Doca 4 — Emboscada"
            value={newSceneName}
            onChangeText={setNewSceneName}
          />
          <Button label="Criar cena" onPress={handleCreateScene} />
        </View>
      </View>
    </Modal>
  );

  if (!activeScene) {
    return (
      <View style={styles.root}>
        <EmptyState
          icon={<Layers size={iconSize.lg} color={colors.accentPrimary} />}
          title="Nenhuma cena criada"
          description={
            isGm
              ? 'Crie a primeira cena para colocar o mapa, grade, tokens e névoa de guerra.'
              : 'Aguarde o mestre preparar a cena da sessão.'
          }
          actionLabel={isGm ? 'Criar cena' : undefined}
          onAction={isGm ? () => setShowNewScene(true) : undefined}
        />
        {newSceneModal}
      </View>
    );
  }

  const tools: { id: BoardTool; label: string; icon: React.ReactNode; gmOnly?: boolean }[] = [
    { id: 'select', label: 'Mover', icon: <Hand size={18} color={tool === 'select' ? colors.textOnAccent : colors.textPrimary} /> },
    { id: 'ruler', label: 'Régua', icon: <Ruler size={18} color={tool === 'ruler' ? colors.textOnAccent : colors.textPrimary} /> },
    { id: 'draw', label: 'Traço', icon: <Pencil size={18} color={tool === 'draw' ? colors.textOnAccent : colors.textPrimary} /> },
    { id: 'text', label: 'Texto', icon: <TypeIcon size={18} color={tool === 'text' ? colors.textOnAccent : colors.textPrimary} /> },
    { id: 'fog_add', label: 'Cobrir', icon: <CloudFog size={18} color={tool === 'fog_add' ? colors.textOnAccent : colors.textPrimary} />, gmOnly: true },
    { id: 'fog_cut', label: 'Revelar', icon: <Eraser size={18} color={tool === 'fog_cut' ? colors.textOnAccent : colors.textPrimary} />, gmOnly: true },
  ];

  const visibleTools = tools.filter((t) => !t.gmOnly || isGm);

  const controlsPanel = (
    <View style={isTablet ? styles.sidePanel : styles.bottomPanel}>
      <View style={styles.sceneRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
          {scenes.map((s) => {
            const active = s.id === activeScene.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => setActiveSceneId(s.id)}
                style={[styles.sceneChip, active && styles.sceneChipActive]}
              >
                <Text style={[styles.sceneChipText, active && styles.sceneChipTextActive]}>
                  {s.name}
                </Text>
              </Pressable>
            );
          })}
          {isGm ? (
            <Pressable
              onPress={() => setShowNewScene(true)}
              style={styles.sceneChip}
              accessibilityLabel="Nova cena"
            >
              <Plus size={14} color={colors.accentPrimary} />
            </Pressable>
          ) : null}
        </ScrollView>
        {!isTablet ? (
          <Pressable
            onPress={() => setToolbarOpen((v) => !v)}
            style={styles.collapseBtn}
            accessibilityLabel={toolbarOpen ? 'Recolher ferramentas' : 'Abrir ferramentas'}
          >
            {toolbarOpen ? (
              <ChevronDown size={18} color={colors.textSecondary} />
            ) : (
              <ChevronUp size={18} color={colors.textSecondary} />
            )}
          </Pressable>
        ) : null}
      </View>

      {toolbarOpen || isTablet ? (
        isTablet ? (
          <>
            <View style={styles.toolGrid}>
              {visibleTools.map((item) => {
                const active = tool === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setTool(item.id)}
                    style={[styles.toolBtn, active && styles.toolBtnActive]}
                  >
                    {item.icon}
                    <Text style={[styles.toolLabel, active && styles.toolLabelActive]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.metaActionsRow}>
              <Pressable onPress={() => setShowAddToken(true)} style={styles.smallActionBtn}>
                <Plus size={15} color={colors.accentPrimary} />
                <Text style={styles.smallActionText}>Token</Text>
              </Pressable>

              {isGm ? (
                <>
                  <Pressable
                    onPress={() => setLayer((l) => (l === 'shared' ? 'gm' : 'shared'))}
                    style={[styles.smallActionBtn, layer === 'gm' && styles.smallActionGm]}
                  >
                    {layer === 'gm' ? (
                      <EyeOff size={15} color={colors.gmBadgeText} />
                    ) : (
                      <Eye size={15} color={colors.playerBadgeText} />
                    )}
                    <Text style={[styles.smallActionText, layer === 'gm' && { color: colors.gmBadgeText }]}>
                      {layer === 'gm' ? 'Camada GM' : 'Camada Geral'}
                    </Text>
                  </Pressable>
                  <Pressable onPress={handleToggleGrid} style={styles.smallActionBtn}>
                    <Grid size={15} color={activeScene.grid_enabled ? colors.accentSecondary : colors.textMuted} />
                    <Text style={styles.smallActionText}>Grade</Text>
                  </Pressable>
                  <Pressable onPress={handleUploadMap} disabled={uploadingMap} style={styles.smallActionBtn}>
                    <ImagePlus size={15} color={colors.textPrimary} />
                    <Text style={styles.smallActionText}>{uploadingMap ? 'Subindo...' : 'Mapa'}</Text>
                  </Pressable>
                </>
              ) : null}

              {selectedEl && (isGm || selectedEl.owner_id === currentUserId) ? (
                <Pressable onPress={handleDeleteSelected} style={styles.deleteBtn}>
                  <Trash2 size={15} color={colors.dangerText} />
                  <Text style={[styles.smallActionText, { color: colors.dangerText }]}>Apagar</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        ) : (
          <View style={{ gap: spacing.xs }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hStrip}>
              {visibleTools.map((item) => {
                const active = tool === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setTool(item.id)}
                    style={[styles.toolBtn, active && styles.toolBtnActive]}
                  >
                    {item.icon}
                    <Text style={[styles.toolLabel, active && styles.toolLabelActive]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hStrip}>
              <Pressable onPress={() => setShowAddToken(true)} style={styles.smallActionBtn}>
                <Plus size={15} color={colors.accentPrimary} />
                <Text style={styles.smallActionText}>Token</Text>
              </Pressable>
              {isGm ? (
                <>
                  <Pressable
                    onPress={() => setLayer((l) => (l === 'shared' ? 'gm' : 'shared'))}
                    style={[styles.smallActionBtn, layer === 'gm' && styles.smallActionGm]}
                  >
                    {layer === 'gm' ? (
                      <EyeOff size={15} color={colors.gmBadgeText} />
                    ) : (
                      <Eye size={15} color={colors.playerBadgeText} />
                    )}
                    <Text style={[styles.smallActionText, layer === 'gm' && { color: colors.gmBadgeText }]}>
                      {layer === 'gm' ? 'Camada GM' : 'Camada Geral'}
                    </Text>
                  </Pressable>
                  <Pressable onPress={handleToggleGrid} style={styles.smallActionBtn}>
                    <Grid size={15} color={activeScene.grid_enabled ? colors.accentSecondary : colors.textMuted} />
                    <Text style={styles.smallActionText}>Grade</Text>
                  </Pressable>
                  <Pressable onPress={handleUploadMap} disabled={uploadingMap} style={styles.smallActionBtn}>
                    <ImagePlus size={15} color={colors.textPrimary} />
                    <Text style={styles.smallActionText}>{uploadingMap ? 'Subindo...' : 'Mapa'}</Text>
                  </Pressable>
                </>
              ) : null}
              {selectedEl && (isGm || selectedEl.owner_id === currentUserId) ? (
                <Pressable onPress={handleDeleteSelected} style={styles.deleteBtn}>
                  <Trash2 size={15} color={colors.dangerText} />
                  <Text style={[styles.smallActionText, { color: colors.dangerText }]}>Apagar</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        )
      ) : null}
    </View>
  );

  return (
    <View style={[styles.root, isTablet && styles.rootTablet]}>
      {isTablet ? controlsPanel : null}

      <View style={styles.canvasWrap}>
        <TabletopCanvas
          scene={activeScene}
          elements={elements}
          mapUrl={mapUrl}
          tokenUrls={tokenUrls}
          tool={tool}
          activeLayer={isGm ? layer : 'shared'}
          isGm={isGm}
          currentUserId={currentUserId}
          ownedCharacterIds={ownedCharacterIds}
          onMoveTokenCommit={handleMoveTokenCommit}
          onCreateStroke={handleCreateStroke}
          onCreateFogRect={handleCreateFogRect}
          onRequestTextAt={(x, y) => {
            setTextInput('');
            setTextModalPos({ x, y });
          }}
          onSelectElement={setSelectedEl}
          selectedElementId={selectedEl?.id}
        />

        <View style={styles.statusPill}>
          <Badge
            label={`${elements.length} itens${isGm ? ' · Visão GM' : ''}`}
            tone={isGm ? 'gm' : 'neutral'}
          />
        </View>
      </View>

      {!isTablet ? controlsPanel : null}

      {newSceneModal}

      {/* Modal: Adicionar Token */}
      <Modal visible={showAddToken} transparent animationType="slide" onRequestClose={() => setShowAddToken(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Adicionar token</Text>
              <Pressable onPress={() => setShowAddToken(false)} style={styles.closeBtn}>
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <Input
              label="Token livre"
              placeholder="Ex.: Viatura, Caixa, Guarda"
              value={customTokenLabel}
              onChangeText={setCustomTokenLabel}
            />
            <Button label="Colocar token livre" onPress={() => handleAddToken(undefined)} />
            {characters.length > 0 ? (
              <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ gap: spacing.xs }}>
                {characters.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => handleAddToken(c)}
                    style={styles.charPickRow}
                  >
                    <Text style={styles.charPickName}>{c.name}</Text>
                    <Badge
                      label={c.type === 'monster' ? 'Monstro' : c.type === 'npc' ? 'NPC' : 'PC'}
                      tone={c.type === 'pc' ? 'player' : 'gm'}
                    />
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Modal: Texto no Mapa */}
      <Modal visible={textModalPos !== null} transparent animationType="fade" onRequestClose={() => setTextModalPos(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Adicionar texto</Text>
              <Pressable onPress={() => setTextModalPos(null)} style={styles.closeBtn}>
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <Input
              label="Rótulo no mapa"
              placeholder="Ex.: Entrada secreta"
              value={textInput}
              onChangeText={setTextInput}
            />
            <Button label="Inserir texto" onPress={handleConfirmText} />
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
  canvasWrap: {
    flex: 1,
    position: 'relative',
  },
  statusPill: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
  },
  sidePanel: {
    width: 248,
    backgroundColor: colors.bgSurface,
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
    padding: spacing.md,
    gap: spacing.md,
  },
  bottomPanel: {
    backgroundColor: colors.bgSurface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  sceneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  sceneChip: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sceneChipActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#292216',
  },
  sceneChipText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  sceneChipTextActive: {
    color: colors.accentPrimary,
  },
  collapseBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
  },
  hStrip: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingRight: spacing.sm,
  },
  toolGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
  },
  toolBtnActive: {
    backgroundColor: colors.accentPrimary,
    borderColor: colors.accentPrimary,
  },
  toolLabel: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  toolLabelActive: {
    color: colors.textOnAccent,
  },
  metaActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgElevated,
  },
  smallActionGm: {
    borderColor: colors.gmBorder,
    backgroundColor: colors.gmBadgeBg,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSurface,
  },
  smallActionText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textPrimary,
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
  charPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  charPickName: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
});
