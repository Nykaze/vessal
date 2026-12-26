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
  BrickWall,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  CloudFog,
  DoorClosed,
  DoorOpen,
  Eraser,
  Eye,
  EyeOff,
  Grid,
  Hand,
  ImagePlus,
  Layers,
  LocateFixed,
  Lock,
  Monitor,
  Pencil,
  Plus,
  Ruler,
  Settings2,
  SlidersHorizontal,
  Sun,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Unlock,
  X,
} from 'lucide-react-native';
import {
  Campaign,
  Character,
  DoorState,
  Scene,
  SceneElement,
  SceneFogExplored,
  SceneLayer,
  SceneWall,
  TableDisplay,
  WallType,
} from '../../types/domain';
import {
  DisplayBroadcastSender,
  approveTableDisplay,
  createDisplayBroadcastSender,
  listCampaignDisplays,
  revokeTableDisplay,
  subscribeCampaignDisplays,
  syncDisplayMediaSignedUrls,
} from '../../services/displays';
import { DisplaysModal } from '../../components/board/DisplaysModal';
import {
  SceneLiveChannel,
  SceneUpdatePatch,
  appendSceneFogExplored,
  clearSceneFogExplored,
  createScene,
  createSceneElement,
  createSceneLiveChannel,
  deleteSceneElement,
  listCampaignScenes,
  listSceneElements,
  listSceneFogExplored,
  moveSceneElement,
  subscribeSceneElementsIncremental,
  subscribeSceneFogExplored,
  subscribeSceneMeta,
  updateScene,
  updateSceneElement,
} from '../../services/scenes';
import { simplifyPolygon, type Point2D } from '../../engine/visibility';
import { type BoardCamera } from '../../engine/boardHelpers';
import { findNextTokenSpawnPosition } from '../../engine/tokenSpawn';
import {
  getBoardViewState,
  patchBoardViewState,
  saveBoardSceneCamera,
} from '../../lib/boardViewState';
import { formatCountPt } from '../../utils/pluralize';
import {
  createSceneWall,
  deleteSceneWall,
  listSceneWalls,
  setDoorState,
  subscribeSceneWallsIncremental,
  updateSceneWall,
} from '../../services/walls';
import { listCampaignCharacters } from '../../services/characters';
import { getAssetMeta, pickAndUploadImage } from '../../services/media';
import { getSignedAssetUrl } from '../../services/signedUrlCache';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { loadOfflineCache, saveOfflineCache } from '../../lib/offlineCache';
import { BoardTool, TabletopCanvas } from '../../components/board/TabletopCanvas';
import { WallInspectorModal } from '../../components/board/WallInspectorModal';
import { SceneSettingsModal } from '../../components/board/SceneSettingsModal';
import { TokenLightInspectorModal } from '../../components/board/TokenLightInspectorModal';
import { Badge, Button, EmptyState, Input } from '../../ui/primitives';
import { confirmDestructive } from '../../utils/confirm';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';

const WALL_TYPE_CHIPS: { id: WallType; label: string; color: string }[] = [
  { id: 'wall', label: 'Parede', color: '#E5E9F0' },
  { id: 'door', label: 'Porta', color: '#E6BE6A' },
  { id: 'window', label: 'Janela', color: '#5EC4D4' },
  { id: 'secret_door', label: 'Secreta', color: '#B892E6' },
  { id: 'terrain', label: 'Terreno', color: '#D48A4E' },
];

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

  const savedView = useMemo(() => getBoardViewState(campaign.id), [campaign.id]);

  const [scenes, setScenes] = useState<Scene[]>([]);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(
    savedView?.activeSceneId ?? campaign.active_scene_id
  );
  const [elements, setElements] = useState<SceneElement[]>([]);
  const [walls, setWalls] = useState<SceneWall[]>([]);
  const [exploredFog, setExploredFog] = useState<SceneFogExplored[]>([]);
  const [remoteDrags, setRemoteDrags] = useState<Record<string, Point2D>>({});
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [displays, setDisplays] = useState<TableDisplay[]>([]);
  const [showDisplaysModal, setShowDisplaysModal] = useState(false);
  const [followCameraEnabled, setFollowCameraEnabled] = useState(true);
  const [recenterSignal, setRecenterSignal] = useState(0);

  const liveChannelRef = React.useRef<SceneLiveChannel | null>(null);
  const displaySendersRef = React.useRef<Map<string, DisplayBroadcastSender>>(new Map());
  const pendingMovesRef = React.useRef<Set<string>>(new Set());
  const syncNoticeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSyncNotice = useCallback((msg: string) => {
    setSyncNotice(msg);
    if (syncNoticeTimerRef.current) clearTimeout(syncNoticeTimerRef.current);
    syncNoticeTimerRef.current = setTimeout(() => setSyncNotice(null), 2400);
  }, []);
  const [mapUrl, setMapUrl] = useState<string | null>(null);
  const [tokenUrls, setTokenUrls] = useState<Record<string, string>>({});

  const [tool, setTool] = useState<BoardTool>(savedView?.tool ?? 'select');
  const [layer, setLayer] = useState<SceneLayer>(savedView?.layer ?? 'shared');
  const [toolbarOpen, setToolbarOpen] = useState<boolean>(savedView?.toolbarOpen ?? true);

  useEffect(() => {
    patchBoardViewState(campaign.id, {
      activeSceneId,
      layer,
      tool,
      toolbarOpen,
    });
  }, [campaign.id, activeSceneId, layer, tool, toolbarOpen]);

  const handleCameraStateChange = useCallback(
    (cam: BoardCamera) => {
      if (!activeSceneId) return;
      saveBoardSceneCamera(campaign.id, activeSceneId, cam);
    },
    [campaign.id, activeSceneId]
  );

  const handleRecenterCamera = () => {
    setRecenterSignal((n) => n + 1);
    showSyncNotice('Câmera centralizada');
  };
  const [selectedEl, setSelectedEl] = useState<SceneElement | null>(null);
  const [selectedWall, setSelectedWall] = useState<SceneWall | null>(null);

  // Estado do editor de paredes ponto a ponto
  const [wallTypeDraft, setWallTypeDraft] = useState<WallType>('wall');
  const [wallSnapEnabled, setWallSnapEnabled] = useState(true);
  const [draftChainOrigin, setDraftChainOrigin] = useState<{ x: number; y: number } | null>(null);
  const [draftWallStart, setDraftWallStart] = useState<{ x: number; y: number } | null>(null);
  const [sessionWallIds, setSessionWallIds] = useState<string[]>([]);

  // Modais
  const [showNewScene, setShowNewScene] = useState(false);
  const [newSceneName, setNewSceneName] = useState('');
  const [showAddToken, setShowAddToken] = useState(false);
  const [customTokenLabel, setCustomTokenLabel] = useState('');
  const [textModalPos, setTextModalPos] = useState<{ x: number; y: number } | null>(null);
  const [textInput, setTextInput] = useState('');
  const [showSceneSettings, setShowSceneSettings] = useState(false);
  const [editingWallModal, setEditingWallModal] = useState(false);
  const [editingElModal, setEditingElModal] = useState(false);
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

  const loadWalls = useCallback(
    async (sceneId: string) => {
      const res = await listSceneWalls(sceneId, isGm);
      if (!res.error) {
        setWalls(res.data);
        await saveOfflineCache(`scene_walls_${sceneId}_${isGm ? 'gm' : 'pl'}`, res.data);
      } else {
        const cached = await loadOfflineCache<SceneWall[]>(
          `scene_walls_${sceneId}_${isGm ? 'gm' : 'pl'}`
        );
        if (cached) setWalls(cached.data);
      }
    },
    [isGm]
  );

  const loadExploredFog = useCallback(async (sceneId: string) => {
    const res = await listSceneFogExplored(sceneId);
    if (!res.error) {
      setExploredFog(res.data);
    }
  }, []);

  const lastFogRecordedRef = React.useRef<Record<string, { x: number; y: number; sig: string }>>({});
  const fogTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleVisionPolygonsComputed = useCallback(
    (polys: { tokenId: string; origin: Point2D; points: Point2D[]; wallSig: string }[]) => {
      if (!activeScene || activeScene.fog_enabled === false) return;
      if (!isGm && !currentUserId) return;
      const toRecord = polys.filter((p) => {
        if (p.points.length < 3) return false;
        const prev = lastFogRecordedRef.current[p.tokenId];
        if (!prev) return true;
        if (prev.sig !== p.wallSig) return true;
        return Math.hypot(p.origin.x - prev.x, p.origin.y - prev.y) >= 28;
      });
      if (toRecord.length === 0) return;

      if (fogTimerRef.current) clearTimeout(fogTimerRef.current);
      fogTimerRef.current = setTimeout(async () => {
        for (const item of toRecord) {
          lastFogRecordedRef.current[item.tokenId] = {
            x: item.origin.x,
            y: item.origin.y,
            sig: item.wallSig,
          };
          const simplified = simplifyPolygon(item.points, 12, 48);
          if (simplified.length < 3) continue;
          const res = await appendSceneFogExplored({
            scene_id: activeScene.id,
            campaign_id: campaign.id,
            op: 'reveal',
            source: 'auto',
            points_json: simplified,
            created_by: currentUserId,
          });
          if (res.data) {
            setExploredFog((prev) =>
              prev.some((f) => f.id === res.data!.id) ? prev : [...prev, res.data!]
            );
          }
        }
      }, 450);
    },
    [activeScene, campaign.id, currentUserId, isGm]
  );

  useEffect(() => {
    loadScenesAndChars();
  }, [loadScenesAndChars]);

  const loadDisplays = useCallback(async () => {
    if (!isGm) return;
    const res = await listCampaignDisplays(campaign.id);
    if (!res.error) setDisplays(res.data);
  }, [campaign.id, isGm]);

  useEffect(() => {
    if (!isGm) return;
    loadDisplays();
    return subscribeCampaignDisplays(campaign.id, () => loadDisplays());
  }, [campaign.id, isGm, loadDisplays]);

  // Mantém canais Broadcast ativos somente para telões aprovados
  useEffect(() => {
    if (!isGm) return;
    const approvedSecrets = new Set(
      displays.filter((d) => d.status === 'approved').map((d) => d.channel_secret)
    );
    const map = displaySendersRef.current;
    for (const [secret, sender] of map.entries()) {
      if (!approvedSecrets.has(secret)) {
        sender.close();
        map.delete(secret);
      }
    }
    for (const secret of approvedSecrets) {
      if (!map.has(secret)) {
        map.set(secret, createDisplayBroadcastSender(secret));
      }
    }
    return () => {};
  }, [displays, isGm]);

  useEffect(() => {
    return () => {
      for (const sender of displaySendersRef.current.values()) sender.close();
      displaySendersRef.current.clear();
    };
  }, []);

  const notifyDisplaysSync = useCallback((reason: string) => {
    for (const sender of displaySendersRef.current.values()) {
      sender.sendSync(reason);
    }
  }, []);

  const charAvatarMap = useMemo(() => {
    const out: Record<string, string | null> = {};
    for (const c of characters) out[c.id] = c.avatar_asset_id;
    return out;
  }, [characters]);

  // Sincroniza URLs assinadas de assets visibility='campaign' quando há telão aprovado
  useEffect(() => {
    if (!isGm || !activeScene) return;
    const hasApproved = displays.some((d) => d.status === 'approved');
    if (!hasApproved) return;
    syncDisplayMediaSignedUrls(campaign.id, activeScene, elements, charAvatarMap).then(() =>
      notifyDisplaysSync('media')
    );
  }, [isGm, campaign.id, activeScene?.id, activeScene?.map_asset_id, elements.length, displays.length, charAvatarMap, notifyDisplaysSync]);

  const handleApproveDisplay = async (d: TableDisplay) => {
    const res = await approveTableDisplay(d.id);
    if (res.error || !res.data) {
      Alert.alert('Erro', res.error ?? 'Falha ao aprovar telão.');
      return;
    }
    setDisplays((prev) => prev.map((item) => (item.id === res.data!.id ? res.data! : item)));
    await syncDisplayMediaSignedUrls(campaign.id, activeScene, elements, charAvatarMap);
    notifyDisplaysSync('approved');
  };

  const handleRevokeDisplay = async (d: TableDisplay) => {
    const sender = displaySendersRef.current.get(d.channel_secret);
    sender?.sendRevoked();
    const res = await revokeTableDisplay(d.id);
    if (res.error || !res.data) {
      Alert.alert('Erro', res.error ?? 'Falha ao revogar telão.');
      return;
    }
    setDisplays((prev) => prev.map((item) => (item.id === res.data!.id ? res.data! : item)));
  };

  const handleCameraChange = useCallback(
    (cam: { centerX: number; centerY: number; scale: number }) => {
      if (!isGm || !followCameraEnabled) return;
      for (const sender of displaySendersRef.current.values()) {
        sender.sendCamera(cam.centerX, cam.centerY, cam.scale);
      }
    },
    [isGm, followCameraEnabled]
  );

  useEffect(() => {
    if (!activeScene) {
      setElements([]);
      setWalls([]);
      setExploredFog([]);
      setRemoteDrags({});
      setMapUrl(null);
      return;
    }
    lastFogRecordedRef.current = {};
    setRemoteDrags({});
    loadElements(activeScene.id);
    loadWalls(activeScene.id);
    loadExploredFog(activeScene.id);

    const unsubEl = subscribeSceneElementsIncremental(activeScene.id, {
      onInsert: (row) => {
        setElements((prev) => (prev.some((e) => e.id === row.id) ? prev : [...prev, row]));
      },
      onUpdate: (row) => {
        setElements((prev) => {
          const exists = prev.find((e) => e.id === row.id);
          if (!exists) return [...prev, row];
          if (pendingMovesRef.current.has(row.id) && row.version < exists.version) return prev;
          if (row.version < exists.version) return prev;
          return prev.map((e) => (e.id === row.id ? row : e));
        });
        setRemoteDrags((prev) => {
          if (!(row.id in prev)) return prev;
          const next = { ...prev };
          delete next[row.id];
          return next;
        });
      },
      onDelete: (id) => {
        setElements((prev) => prev.filter((e) => e.id !== id));
      },
    });

    const unsubWalls = subscribeSceneWallsIncremental(activeScene.id, isGm, {
      onInsert: (wall) => {
        setWalls((prev) => (prev.some((w) => w.id === wall.id) ? prev : [...prev, wall]));
      },
      onUpdate: (wall) => {
        setWalls((prev) => {
          const exists = prev.find((w) => w.id === wall.id);
          if (!exists) return [...prev, wall];
          if (wall.version < exists.version) return prev;
          return prev.map((w) => (w.id === wall.id ? wall : w));
        });
      },
      onDelete: (id) => {
        setWalls((prev) => prev.filter((w) => w.id !== id));
      },
    });

    const unsubFog = subscribeSceneFogExplored(activeScene.id, () => loadExploredFog(activeScene.id));
    const unsubMeta = subscribeSceneMeta(activeScene.id, (fresh) => {
      if (!fresh) return;
      setScenes((prev) => prev.map((s) => (s.id === fresh.id ? fresh : s)));
    });

    const live = createSceneLiveChannel(activeScene.id, {
      onTokenDrag: ({ elementId, x, y }) => {
        if (pendingMovesRef.current.has(elementId)) return;
        setRemoteDrags((prev) => ({ ...prev, [elementId]: { x, y } }));
      },
    });
    liveChannelRef.current = live;

    return () => {
      unsubEl();
      unsubWalls();
      unsubFog();
      unsubMeta();
      live.unsubscribe();
      liveChannelRef.current = null;
      if (fogTimerRef.current) clearTimeout(fogTimerRef.current);
      if (syncNoticeTimerRef.current) clearTimeout(syncNoticeTimerRef.current);
    };
  }, [activeScene?.id, isGm, loadElements, loadWalls, loadExploredFog]);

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

  // Resolve miniaturas dos personagens E dos assets diretos de token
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
      for (const el of elements) {
        if (el.type !== 'token' || !el.asset_id) continue;
        const meta = await getAssetMeta(el.asset_id);
        if (!meta) continue;
        const signed = await getSignedAssetUrl(meta.thumb_path ?? meta.storage_path);
        if (signed) next[el.asset_id] = signed;
      }
      if (alive) setTokenUrls(next);
    };
    resolveThumbs();
    return () => {
      alive = false;
    };
  }, [characters, elements]);

  const resetWallChain = () => {
    setDraftWallStart(null);
    setDraftChainOrigin(null);
  };

  const handleSelectTool = (next: BoardTool) => {
    setTool(next);
    if (next !== 'wall') resetWallChain();
    if (next !== 'select' && next !== 'wall') setSelectedWall(null);
  };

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

  const handleSaveSceneSettings = async (patch: SceneUpdatePatch) => {
    if (!activeScene || !isGm) return;
    const res = await updateScene(activeScene.id, patch);
    if (res.error || !res.data) {
      Alert.alert('Erro', res.error ?? 'Falha ao salvar configurações da cena.');
      return;
    }
    setScenes((prev) => prev.map((s) => (s.id === res.data!.id ? res.data! : s)));
    setShowSceneSettings(false);
  };

  const handleClearExploredFog = () => {
    if (!activeScene || !isGm) return;
    confirmDestructive({
      title: 'Limpar névoa explorada',
      message: 'Toda a memória de áreas já exploradas nesta cena será apagada para os jogadores.',
      confirmLabel: 'Limpar névoa',
      onConfirm: async () => {
        const res = await clearSceneFogExplored(activeScene.id);
        if (res.error) Alert.alert('Erro', res.error);
        else {
          setExploredFog([]);
          lastFogRecordedRef.current = {};
          Alert.alert('Memória limpa', 'A névoa explorada desta cena foi reiniciada.');
        }
      },
    });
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
    const cellSize = Number(activeScene.grid_size) || 64;
    const existingTokens = elements
      .filter((el) => el.type === 'token')
      .map((el) => ({ x: Number(el.x) || 0, y: Number(el.y) || 0 }));
    const spawn = findNextTokenSpawnPosition({
      sceneWidth: Number(activeScene.width) || 1600,
      sceneHeight: Number(activeScene.height) || 1200,
      cellSize,
      existingTokens,
    });
    const res = await createSceneElement({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      type: 'token',
      layer: tokenLayer,
      owner_id: currentUserId,
      character_id: character?.id ?? null,
      asset_id: character?.avatar_asset_id ?? null,
      x: spawn.x,
      y: spawn.y,
      width: cellSize,
      height: cellSize,
      z_index: 20,
      data_json: {
        label: character?.name ?? (customTokenLabel.trim() || 'Token'),
        sizeCells: 1,
        isPlayerVision: character ? character.type === 'pc' : tokenLayer === 'shared',
        vision: { enabled: true, rangeCells: 8, darkvisionCells: 0 },
        light: { enabled: false, brightCells: 4, dimCells: 8, color: '#F5B54D', intensity: 0.85, flicker: false },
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

  const handleWallTapPoint = async (pt: { x: number; y: number }) => {
    if (!activeScene || !isGm) return;
    if (!draftWallStart) {
      setDraftWallStart(pt);
      setDraftChainOrigin(pt);
      return;
    }
    if (Math.hypot(pt.x - draftWallStart.x, pt.y - draftWallStart.y) < 4) return;
    const res = await createSceneWall({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      x1: draftWallStart.x,
      y1: draftWallStart.y,
      x2: pt.x,
      y2: pt.y,
      wall_type: wallTypeDraft,
      door_state: wallTypeDraft === 'secret_door' ? 'secret' : 'closed',
    });
    if (res.error || !res.data) {
      Alert.alert('Erro na parede', res.error ?? 'Falha ao salvar segmento.');
      return;
    }
    setWalls((prev) => [...prev, res.data!]);
    setSessionWallIds((prev) => [...prev, res.data!.id]);
    setDraftWallStart(pt);
  };

  const handleCloseRoom = async () => {
    if (!activeScene || !isGm || !draftWallStart || !draftChainOrigin) return;
    if (Math.hypot(draftWallStart.x - draftChainOrigin.x, draftWallStart.y - draftChainOrigin.y) < 8) {
      resetWallChain();
      return;
    }
    const res = await createSceneWall({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      x1: draftWallStart.x,
      y1: draftWallStart.y,
      x2: draftChainOrigin.x,
      y2: draftChainOrigin.y,
      wall_type: wallTypeDraft,
      door_state: wallTypeDraft === 'secret_door' ? 'secret' : 'closed',
    });
    if (res.data) {
      setWalls((prev) => [...prev, res.data!]);
      setSessionWallIds((prev) => [...prev, res.data!.id]);
    }
    resetWallChain();
  };

  const handleUndoWall = async () => {
    if (sessionWallIds.length === 0) {
      resetWallChain();
      return;
    }
    const lastId = sessionWallIds[sessionWallIds.length - 1];
    const lastWall = walls.find((w) => w.id === lastId);
    const res = await deleteSceneWall(lastId);
    if (!res.error) {
      setWalls((prev) => prev.filter((w) => w.id !== lastId));
      setSessionWallIds((prev) => prev.slice(0, -1));
      if (lastWall) setDraftWallStart({ x: lastWall.x1, y: lastWall.y1 });
    }
  };

  const handleQuickDoorState = async (wall: SceneWall, nextState: DoorState) => {
    const res = await setDoorState(wall, nextState);
    if (res.error || !res.data) {
      Alert.alert('Erro na porta', res.error ?? 'Falha ao atualizar estado.');
      return;
    }
    setWalls((prev) => prev.map((w) => (w.id === res.data!.id ? res.data! : w)));
    setSelectedWall(res.data);
    notifyDisplaysSync('door_state');
  };

  const handleSaveWallInspector = async (patch: {
    wall_type: WallType;
    door_state: DoorState;
    blocks_vision: boolean;
    blocks_light: boolean;
    blocks_movement: boolean;
  }) => {
    if (!selectedWall) return;
    const res = await updateSceneWall(selectedWall.id, patch, selectedWall.version);
    if (res.error || !res.data) {
      Alert.alert('Erro', res.error ?? 'Falha ao salvar segmento.');
      return;
    }
    setWalls((prev) => prev.map((w) => (w.id === res.data!.id ? res.data! : w)));
    setSelectedWall(res.data);
    setEditingWallModal(false);
  };

  const handleDeleteWall = () => {
    if (!selectedWall) return;
    const target = selectedWall;
    confirmDestructive({
      title: 'Apagar segmento',
      message: 'Remover este segmento do mapa? A visão, luz e colisão serão recalculadas.',
      confirmLabel: 'Apagar',
      onConfirm: async () => {
        const res = await deleteSceneWall(target.id);
        if (!res.error) {
          setWalls((prev) => prev.filter((w) => w.id !== target.id));
          setSelectedWall(null);
          setEditingWallModal(false);
        }
      },
    });
  };

  const handlePlaceLightAt = async (x: number, y: number) => {
    if (!activeScene || !isGm) return;
    const res = await createSceneElement({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      type: 'light',
      layer: 'shared',
      owner_id: currentUserId,
      x,
      y,
      width: 28,
      height: 28,
      z_index: 25,
      data_json: {
        label: 'Tocha',
        brightCells: 4,
        dimCells: 8,
        color: '#F5B54D',
        intensity: 0.9,
        enabled: true,
        flicker: false,
      },
    });
    if (res.data) {
      setElements((prev) => [...prev, res.data!]);
      setSelectedEl(res.data);
      setEditingElModal(true);
    }
  };

  const handleSaveElementInspector = async (patch: {
    layer: SceneLayer;
    asset_id?: string | null;
    width: number;
    height: number;
    rotation: number;
    data_json: Record<string, unknown>;
  }) => {
    if (!selectedEl) return;
    const res = await updateSceneElement(selectedEl.id, patch, selectedEl.version);
    if (res.error && !res.data) {
      Alert.alert('Erro', res.error);
      return;
    }
    if (res.data) {
      setElements((prev) => prev.map((e) => (e.id === res.data!.id ? res.data! : e)));
      setSelectedEl(res.data);
    }
    setEditingElModal(false);
  };

  const handleTokenDragLive = useCallback(
    (elementId: string, x: number, y: number) => {
      liveChannelRef.current?.broadcastDrag(elementId, x, y, currentUserId);
      for (const sender of displaySendersRef.current.values()) {
        sender.sendTokenDrag(elementId, x, y);
      }
    },
    [currentUserId]
  );

  const handleMoveTokenCommit = async (el: SceneElement, x: number, y: number) => {
    pendingMovesRef.current.add(el.id);
    setElements((prev) =>
      prev.map((item) => (item.id === el.id ? { ...item, x, y } : item))
    );
    const res = await moveSceneElement(el.id, el.version, x, y);
    pendingMovesRef.current.delete(el.id);
    if (res.data) {
      // Posição final sempre autoritativa do servidor (evita duplicar ou divergir)
      setElements((prev) =>
        prev.map((item) => (item.id === el.id ? res.data! : item))
      );
      setRemoteDrags((prev) => {
        if (!(el.id in prev)) return prev;
        const next = { ...prev };
        delete next[el.id];
        return next;
      });
      liveChannelRef.current?.broadcastSyncPulse('token_moved');
      notifyDisplaysSync('token_moved');
    }
    if (res.conflict) {
      showSyncNotice('Posição sincronizada com o servidor');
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
    const rectPts: Point2D[] = [
      { x: Math.round(x), y: Math.round(y) },
      { x: Math.round(x + w), y: Math.round(y) },
      { x: Math.round(x + w), y: Math.round(y + h) },
      { x: Math.round(x), y: Math.round(y + h) },
    ];
    const res = await appendSceneFogExplored({
      scene_id: activeScene.id,
      campaign_id: campaign.id,
      op: type === 'fog_cut' ? 'reveal' : 'hide',
      source: 'manual',
      points_json: rectPts,
      created_by: currentUserId,
    });
    if (res.data) {
      setExploredFog((prev) =>
        prev.some((f) => f.id === res.data!.id) ? prev : [...prev, res.data!]
      );
    }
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

  const handleDeleteSelected = () => {
    if (!selectedEl) return;
    const target = selectedEl;
    const label = String(target.data_json?.label ?? target.data_json?.text ?? 'este elemento');
    confirmDestructive({
      title: 'Apagar elemento do quadro',
      message: `Remover "${label}" desta cena? Esta ação não pode ser desfeita.`,
      confirmLabel: 'Apagar',
      onConfirm: async () => {
        const res = await deleteSceneElement(target.id);
        if (!res.error) {
          setElements((prev) => prev.filter((e) => e.id !== target.id));
          setSelectedEl(null);
          setEditingElModal(false);
        }
      },
    });
  };

  const canEditSelectedEl =
    Boolean(selectedEl) &&
    (isGm || (selectedEl!.type === 'token' && selectedEl!.owner_id === currentUserId));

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
              ? 'Crie a primeira cena para colocar o mapa, grade, paredes, luzes e tokens.'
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
    { id: 'wall', label: 'Paredes', icon: <BrickWall size={18} color={tool === 'wall' ? colors.textOnAccent : colors.textPrimary} />, gmOnly: true },
    { id: 'light', label: 'Luz', icon: <Sun size={18} color={tool === 'light' ? colors.textOnAccent : colors.textPrimary} />, gmOnly: true },
    { id: 'ruler', label: 'Régua', icon: <Ruler size={18} color={tool === 'ruler' ? colors.textOnAccent : colors.textPrimary} /> },
    { id: 'draw', label: 'Traço', icon: <Pencil size={18} color={tool === 'draw' ? colors.textOnAccent : colors.textPrimary} /> },
    { id: 'text', label: 'Texto', icon: <TypeIcon size={18} color={tool === 'text' ? colors.textOnAccent : colors.textPrimary} /> },
    { id: 'fog_add', label: 'Cobrir', icon: <CloudFog size={18} color={tool === 'fog_add' ? colors.textOnAccent : colors.textPrimary} />, gmOnly: true },
    { id: 'fog_cut', label: 'Revelar', icon: <Eraser size={18} color={tool === 'fog_cut' ? colors.textOnAccent : colors.textPrimary} />, gmOnly: true },
  ];

  const visibleTools = tools.filter((t) => !t.gmOnly || isGm);

  const wallSubBar = isGm && tool === 'wall' ? (
    <View style={styles.wallSubBar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hStrip}>
        {WALL_TYPE_CHIPS.map((wt) => {
          const active = wallTypeDraft === wt.id;
          return (
            <Pressable
              key={wt.id}
              onPress={() => setWallTypeDraft(wt.id)}
              style={[
                styles.subChip,
                active && { borderColor: wt.color, backgroundColor: '#252A30' },
              ]}
            >
              <View style={[styles.typeDot, { backgroundColor: wt.color }]} />
              <Text style={[styles.subChipText, active && { color: colors.textPrimary }]}>{wt.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hStrip}>
        <Pressable
          onPress={() => setWallSnapEnabled((v) => !v)}
          style={[styles.subChip, wallSnapEnabled && styles.subChipOn]}
        >
          <Grid size={14} color={wallSnapEnabled ? colors.accentSecondary : colors.textMuted} />
          <Text style={styles.subChipText}>{wallSnapEnabled ? 'Encaixe ligado' : 'Encaixe desligado'}</Text>
        </Pressable>
        {draftWallStart && sessionWallIds.length >= 2 ? (
          <Pressable onPress={handleCloseRoom} style={[styles.subChip, styles.subChipAccent]}>
            <Text style={[styles.subChipText, { color: colors.textOnAccent }]}>Fechar sala</Text>
          </Pressable>
        ) : null}
        {draftWallStart ? (
          <Pressable onPress={resetWallChain} style={styles.subChip}>
            <Text style={styles.subChipText}>Nova linha</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={handleUndoWall}
          disabled={sessionWallIds.length === 0 && !draftWallStart}
          style={[styles.subChip, sessionWallIds.length === 0 && !draftWallStart && { opacity: 0.45 }]}
        >
          <Undo2 size={14} color={colors.textPrimary} />
          <Text style={styles.subChipText}>Desfazer</Text>
        </Pressable>
      </ScrollView>
    </View>
  ) : null;

  const metaActions = (
    <>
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
          <Pressable onPress={() => setShowSceneSettings(true)} style={styles.smallActionBtn}>
            <Settings2 size={15} color={colors.textPrimary} />
            <Text style={styles.smallActionText}>Cena</Text>
          </Pressable>
          <Pressable onPress={() => setShowDisplaysModal(true)} style={[styles.smallActionBtn, displays.some((d) => d.status === 'pending') && styles.smallActionGm]}>
            <Monitor size={15} color={displays.some((d) => d.status === 'pending') ? colors.accentPrimary : colors.textPrimary} />
            <Text style={styles.smallActionText}>
              {displays.filter((d) => d.status === 'pending').length > 0
                ? `Telão (${displays.filter((d) => d.status === 'pending').length})`
                : 'Telão'}
            </Text>
          </Pressable>
          <Pressable onPress={handleUploadMap} disabled={uploadingMap} style={styles.smallActionBtn}>
            <ImagePlus size={15} color={colors.textPrimary} />
            <Text style={styles.smallActionText}>{uploadingMap ? 'Subindo...' : 'Mapa'}</Text>
          </Pressable>
        </>
      ) : null}
      {canEditSelectedEl && (selectedEl?.type === 'token' || selectedEl?.type === 'light') ? (
        <Pressable onPress={() => setEditingElModal(true)} style={styles.smallActionBtn}>
          <SlidersHorizontal size={15} color={colors.accentPrimary} />
          <Text style={styles.smallActionText}>Editar</Text>
        </Pressable>
      ) : null}
      {selectedEl && (isGm || selectedEl.owner_id === currentUserId) ? (
        <Pressable onPress={handleDeleteSelected} style={styles.deleteBtn}>
          <Trash2 size={15} color={colors.dangerText} />
          <Text style={[styles.smallActionText, { color: colors.dangerText }]}>Apagar</Text>
        </Pressable>
      ) : null}
    </>
  );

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
        <Pressable
          onPress={() => setToolbarOpen((v) => !v)}
          style={styles.collapseBtn}
          accessibilityLabel={toolbarOpen ? 'Recolher ferramentas' : 'Abrir ferramentas'}
        >
          {isTablet ? (
            <ChevronLeft size={18} color={colors.textSecondary} />
          ) : toolbarOpen ? (
            <ChevronDown size={18} color={colors.textSecondary} />
          ) : (
            <ChevronUp size={18} color={colors.textSecondary} />
          )}
        </Pressable>
      </View>

      {isTablet ? (
        <ScrollView
          showsVerticalScrollIndicator
          contentContainerStyle={styles.sidePanelScroll}
        >
          <View style={styles.toolGrid}>
            {visibleTools.map((item) => {
              const active = tool === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => handleSelectTool(item.id)}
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
          {wallSubBar}
          <View style={styles.metaActionsRow}>{metaActions}</View>
        </ScrollView>
      ) : toolbarOpen ? (
        <View style={{ gap: spacing.xs }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hStrip}>
            {visibleTools.map((item) => {
              const active = tool === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => handleSelectTool(item.id)}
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
          {wallSubBar}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hStrip}>
            {metaActions}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  // Barra rápida flutuante quando o GM toca em uma porta durante o jogo
  const selectedDoorBar =
    isGm && selectedWall && !editingWallModal ? (
      <View style={styles.doorQuickBar}>
        <Text style={styles.doorQuickTitle}>
          {selectedWall.wall_type === 'secret_door'
            ? 'Porta secreta'
            : selectedWall.wall_type === 'door'
              ? 'Porta'
              : selectedWall.wall_type === 'window'
                ? 'Janela'
                : selectedWall.wall_type === 'terrain'
                  ? 'Terreno'
                  : 'Parede'}
        </Text>
        {selectedWall.wall_type === 'door' || selectedWall.wall_type === 'secret_door' ? (
          <>
            <Pressable
              onPress={() =>
                handleQuickDoorState(
                  selectedWall,
                  selectedWall.door_state === 'open' ? 'closed' : 'open'
                )
              }
              style={[styles.quickBtn, selectedWall.door_state === 'open' && styles.quickBtnOpen]}
            >
              {selectedWall.door_state === 'open' ? (
                <DoorClosed size={18} color={colors.textPrimary} />
              ) : (
                <DoorOpen size={18} color={colors.textOnAccent} />
              )}
              <Text
                style={[
                  styles.quickBtnText,
                  selectedWall.door_state !== 'open' && { color: colors.textOnAccent },
                ]}
              >
                {selectedWall.door_state === 'open' ? 'Fechar' : 'Abrir'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                handleQuickDoorState(
                  selectedWall,
                  selectedWall.door_state === 'locked' ? 'closed' : 'locked'
                )
              }
              style={styles.quickBtn}
            >
              {selectedWall.door_state === 'locked' ? (
                <Unlock size={18} color={colors.accentSecondary} />
              ) : (
                <Lock size={18} color={colors.textPrimary} />
              )}
              <Text style={styles.quickBtnText}>
                {selectedWall.door_state === 'locked' ? 'Destrancar' : 'Trancar'}
              </Text>
            </Pressable>
            {selectedWall.wall_type === 'secret_door' ? (
              <Pressable
                onPress={() =>
                  handleQuickDoorState(
                    selectedWall,
                    selectedWall.door_state === 'secret' ? 'closed' : 'secret'
                  )
                }
                style={styles.quickBtn}
              >
                <Eye size={18} color="#B892E6" />
                <Text style={styles.quickBtnText}>
                  {selectedWall.door_state === 'secret' ? 'Revelar' : 'Esconder'}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
        <Pressable onPress={() => setEditingWallModal(true)} style={styles.quickBtn}>
          <SlidersHorizontal size={18} color={colors.accentPrimary} />
          <Text style={styles.quickBtnText}>Editar</Text>
        </Pressable>
        <Pressable onPress={() => setSelectedWall(null)} style={styles.quickCloseBtn}>
          <X size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
    ) : null;

  return (
    <View style={[styles.root, isTablet && styles.rootTablet]}>
      {isTablet && toolbarOpen ? controlsPanel : null}

      <View style={styles.canvasWrap}>
        <TabletopCanvas
          scene={activeScene}
          elements={elements}
          walls={walls}
          exploredFog={exploredFog}
          mapUrl={mapUrl}
          tokenUrls={tokenUrls}
          tool={tool}
          activeLayer={isGm ? layer : 'shared'}
          isGm={isGm}
          currentUserId={currentUserId}
          ownedCharacterIds={ownedCharacterIds}
          wallSnapEnabled={wallSnapEnabled}
          draftWallStart={draftWallStart}
          remoteDrags={remoteDrags}
          onWallTapPoint={handleWallTapPoint}
          onSelectWall={setSelectedWall}
          selectedWallId={selectedWall?.id}
          onPlaceLightAt={handlePlaceLightAt}
          onMoveTokenCommit={handleMoveTokenCommit}
          onTokenDragLive={handleTokenDragLive}
          onCameraChange={isGm ? handleCameraChange : undefined}
          initialCamera={savedView?.cameraByScene?.[activeScene.id] ?? null}
          recenterSignal={recenterSignal}
          onCameraStateChange={handleCameraStateChange}
          onVisionPolygonsComputed={handleVisionPolygonsComputed}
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
          {isTablet && !toolbarOpen ? (
            <Pressable
              onPress={() => setToolbarOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Abrir ferramentas do quadro"
              style={styles.floatingToolsBtn}
            >
              <SlidersHorizontal size={15} color={colors.textOnAccent} />
              <Text style={styles.floatingToolsText} numberOfLines={1}>
                {`Ferramentas · ${activeScene.name}`}
              </Text>
            </Pressable>
          ) : null}
          <Badge
            label={
              syncNotice
                ? syncNotice
                : tool === 'wall'
                  ? draftWallStart
                    ? 'Toque no próximo ponto'
                    : 'Toque para iniciar parede'
                  : tool === 'light'
                    ? 'Toque para posicionar luz'
                    : `${formatCountPt(elements.length, 'item', 'itens')} · ${formatCountPt(walls.length, 'parede', 'paredes')}${isGm ? ' · GM' : ''}`
            }
            tone={syncNotice ? 'player' : isGm ? 'gm' : 'neutral'}
          />
        </View>

        <Pressable
          onPress={handleRecenterCamera}
          accessibilityRole="button"
          accessibilityLabel="Centralizar câmera na cena"
          style={({ pressed }) => [styles.recenterBtn, pressed && { opacity: 0.8 }]}
        >
          <LocateFixed size={15} color={colors.textPrimary} />
          <Text style={styles.recenterText}>Centralizar</Text>
        </Pressable>

        {selectedDoorBar}
      </View>

      {!isTablet ? controlsPanel : null}

      {newSceneModal}

      <WallInspectorModal
        wall={selectedWall}
        visible={editingWallModal}
        onClose={() => setEditingWallModal(false)}
        onSave={handleSaveWallInspector}
        onDelete={handleDeleteWall}
      />

      <SceneSettingsModal
        scene={activeScene}
        visible={showSceneSettings}
        onClose={() => setShowSceneSettings(false)}
        onSave={handleSaveSceneSettings}
        onClearExploredFog={handleClearExploredFog}
      />

      <DisplaysModal
        visible={showDisplaysModal}
        onClose={() => setShowDisplaysModal(false)}
        campaign={campaign}
        displays={displays}
        followCameraEnabled={followCameraEnabled}
        onToggleFollowCamera={setFollowCameraEnabled}
        onApprove={handleApproveDisplay}
        onRevoke={handleRevokeDisplay}
      />

      <TokenLightInspectorModal
        element={selectedEl}
        visible={editingElModal}
        isGm={isGm}
        gridSize={Number(activeScene.grid_size) || 64}
        campaignId={campaign.id}
        currentUserId={currentUserId}
        onClose={() => setEditingElModal(false)}
        onSave={handleSaveElementInspector}
        onDelete={handleDeleteSelected}
      />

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
                      label={c.type === 'monster' ? 'Monstro' : c.type === 'npc' ? 'NPC' : 'Jogador'}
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
              maxLength={160}
              multiline
              helper={`${textInput.length}/160 (quebra automática dentro da caixa)`}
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
    maxWidth: '64%',
  },
  floatingToolsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.accentPrimary,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
  },
  floatingToolsText: {
    ...type.caption,
    fontWeight: '700',
    color: colors.textOnAccent,
    maxWidth: 180,
  },
  recenterBtn: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(26, 31, 36, 0.92)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  recenterText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  doorQuickBar: {
    position: 'absolute',
    bottom: spacing.sm,
    left: spacing.sm,
    right: spacing.sm,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
    padding: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  doorQuickTitle: {
    ...type.caption,
    fontWeight: '700',
    color: colors.accentPrimary,
    paddingHorizontal: spacing.xs,
  },
  quickBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgElevated,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickBtnOpen: {
    borderColor: colors.accentSecondary,
  },
  quickBtnText: {
    ...type.caption,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  quickCloseBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
  },
  sidePanel: {
    width: 260,
    backgroundColor: colors.bgSurface,
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sidePanelScroll: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  bottomPanel: {
    backgroundColor: colors.bgSurface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  wallSubBar: {
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderSubtle,
  },
  subChip: {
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
  subChipOn: {
    borderColor: colors.accentSecondary,
  },
  subChipAccent: {
    backgroundColor: colors.accentPrimary,
    borderColor: colors.accentPrimary,
  },
  subChipText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  typeDot: {
    width: 9,
    height: 9,
    borderRadius: radius.pill,
  },
  sceneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  sceneChip: {
    minHeight: 36,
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
    width: 40,
    height: 40,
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
    minHeight: 44,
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
    minHeight: 40,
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
    minHeight: 40,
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
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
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
