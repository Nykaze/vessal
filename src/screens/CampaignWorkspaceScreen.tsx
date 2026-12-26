import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BookOpen,
  Camera,
  Crown,
  Dices,
  FileText,
  ListOrdered,
  Map as MapIcon,
  Package,
  Settings2,
  Shield,
  Skull,
  SlidersHorizontal,
  User as UserIcon,
  Users,
} from 'lucide-react-native';
import { Campaign, CampaignModules, CampaignWithRole, RpgSystem } from '../types/domain';
import { useAuth } from '../contexts/AuthContext';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { getCampaignById, updateCampaignModules } from '../services/campaigns';
import { getSystemById } from '../services/systems';
import { MembersModal } from '../components/campaigns/MembersModal';
import { DiceDrawer } from '../components/modules/DiceDrawer';
import { InitiativeDrawer } from '../components/modules/InitiativeDrawer';
import { ModulesSettingsModal } from '../components/modules/ModulesSettingsModal';
import { CharactersTab } from './tabs/CharactersTab';
import { SystemTab } from './tabs/SystemTab';
import { NotesTab } from './tabs/NotesTab';
import { BoardTab } from './tabs/BoardTab';
import { ItemsTab } from './tabs/ItemsTab';
import { AssetImage } from '../components/common/AssetImage';
import { pickAndUploadImage } from '../services/media';
import { forceUpdateCharacter } from '../services/characters';
import { Alert } from 'react-native';
import { Badge, Button, ScreenHeader } from '../ui/primitives';
import { emitCampaignRemoved, emitCampaignUpdated } from '../lib/campaignEvents';
import { DirtyGuardActions, confirmUnsavedChanges } from '../utils/confirm';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../theme/tokens';

export type WorkspaceTab = 'sheets' | 'items' | 'board' | 'notes' | 'system';

const TABS: { id: WorkspaceTab; label: string }[] = [
  { id: 'sheets', label: 'Fichas' },
  { id: 'items', label: 'Itens' },
  { id: 'board', label: 'Quadro' },
  { id: 'notes', label: 'Anotações' },
  { id: 'system', label: 'Sistema' },
];

export function CampaignWorkspaceScreen({
  initialCampaign,
  onBack,
}: {
  initialCampaign: CampaignWithRole;
  onBack: () => void;
}) {
  const { user } = useAuth();
  const { isTablet, isLandscape, height } = useBreakpoint();
  const isShortLandscape = isLandscape && height < 520;

  const [campaign, setCampaign] = useState<Campaign>(initialCampaign);
  const [system, setSystem] = useState<RpgSystem | null>(null);
  const [role] = useState(initialCampaign.role);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('sheets');
  const [membersOpen, setMembersOpen] = useState(false);
  const [diceOpen, setDiceOpen] = useState(false);
  const [initOpen, setInitOpen] = useState(false);
  const [modulesOpen, setModulesOpen] = useState(false);
  const [headerHint, setHeaderHint] = useState<string | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showHeaderHint = useCallback((msg: string) => {
    setHeaderHint(msg);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setHeaderHint(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  const dirtyRef = useRef<{ dirty: boolean; actions?: DirtyGuardActions }>({ dirty: false });
  const handleDirtyChange = useCallback((dirty: boolean, actions?: DirtyGuardActions) => {
    dirtyRef.current = { dirty, actions };
  }, []);

  const guardNavigation = useCallback(async (proceed: () => void) => {
    if (!dirtyRef.current.dirty || !dirtyRef.current.actions) {
      proceed();
      return;
    }
    const ok = await confirmUnsavedChanges({
      onSave: dirtyRef.current.actions.save,
      onDiscard: dirtyRef.current.actions.discard,
    });
    if (ok) proceed();
  }, []);

  const handleSelectTab = (tabId: WorkspaceTab) => {
    if (tabId === activeTab) return;
    void guardNavigation(() => setActiveTab(tabId));
  };

  const handleSafeBack = () => {
    void guardNavigation(onBack);
  };

  const isGm = role === 'gm';
  const modules: CampaignModules = campaign.modules ?? { dice_roller: true, initiative: true };

  const handleModulesChange = async (next: CampaignModules) => {
    setCampaign((prev) => ({ ...prev, modules: next }));
    const res = await updateCampaignModules(campaign.id, next);
    if (res.data) setCampaign(res.data);
  };

  const refreshCampaign = useCallback(async () => {
    const fresh = await getCampaignById(campaign.id);
    if (fresh) {
      setCampaign(fresh);
      if (fresh.system_id) {
        const sys = await getSystemById(fresh.system_id);
        setSystem(sys);
      } else {
        setSystem(null);
      }
    }
  }, [campaign.id]);

  useEffect(() => {
    refreshCampaign();
  }, [refreshCampaign]);

  const renderTabIcon = (tabId: WorkspaceTab, active: boolean) => {
    const color = active ? colors.accentPrimary : colors.textSecondary;
    if (tabId === 'sheets') return <BookOpen size={iconSize.md} color={color} />;
    if (tabId === 'items') return <Package size={iconSize.md} color={color} />;
    if (tabId === 'board') return <MapIcon size={iconSize.md} color={color} />;
    if (tabId === 'notes') return <FileText size={iconSize.md} color={color} />;
    return <SlidersHorizontal size={iconSize.md} color={color} />;
  };

  const renderTabBody = () => {
    if (activeTab === 'sheets') {
      return (
        <CharactersTab
          campaign={campaign}
          system={system}
          currentUserId={user?.id ?? ''}
          isGm={isGm}
          onDirtyChange={handleDirtyChange}
          renderAvatar={(char) => (
            <AssetImage
              assetId={char.avatar_asset_id}
              thumb
              style={{ width: 44, height: 44, borderRadius: radius.md }}
              fallback={
                char.type === 'monster' ? (
                  <Skull size={18} color={colors.gmBadgeText} />
                ) : char.type === 'npc' ? (
                  <UserIcon size={18} color={colors.gmBadgeText} />
                ) : (
                  <Shield size={18} color={colors.playerBadgeText} />
                )
              }
            />
          )}
          renderSheetAvatar={(char, onUpdated) => {
            const canEditPhoto = isGm || (char.owner_id === user?.id && char.type === 'pc');
            const handlePick = async () => {
              if (!canEditPhoto || !user) return;
              const up = await pickAndUploadImage({
                ownerId: user.id,
                campaignId: campaign.id,
                kind: 'character',
                visibility: char.visibility,
              });
              if (up.error) {
                Alert.alert('Erro na imagem', up.error);
                return;
              }
              if (!up.asset) return;
              const updated = await forceUpdateCharacter(char.id, {
                avatar_asset_id: up.asset.id,
              });
              if (updated.data) onUpdated(updated.data);
            };
            return (
              <Pressable
                onPress={handlePick}
                disabled={!canEditPhoto}
                accessibilityRole="button"
                accessibilityLabel="Trocar retrato da ficha"
                style={{ marginTop: 22, position: 'relative' }}
              >
                <AssetImage
                  assetId={char.avatar_asset_id}
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: colors.borderStrong,
                  }}
                  fallback={
                    char.type === 'monster' ? (
                      <Skull size={24} color={colors.gmBadgeText} />
                    ) : (
                      <UserIcon size={24} color={colors.textSecondary} />
                    )
                  }
                />
                {canEditPhoto ? (
                  <View
                    style={{
                      position: 'absolute',
                      right: -4,
                      bottom: -4,
                      width: 24,
                      height: 24,
                      borderRadius: radius.pill,
                      backgroundColor: colors.accentPrimary,
                      borderWidth: 2,
                      borderColor: colors.bgSurface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Camera size={12} color={colors.textOnAccent} />
                  </View>
                ) : null}
              </Pressable>
            );
          }}
        />
      );
    }
    if (activeTab === 'items') {
      return (
        <ItemsTab
          campaign={campaign}
          system={system}
          currentUserId={user?.id ?? ''}
          isGm={isGm}
        />
      );
    }
    if (activeTab === 'board') {
      return (
        <BoardTab
          campaign={campaign}
          currentUserId={user?.id ?? ''}
          isGm={isGm}
        />
      );
    }
    if (activeTab === 'notes') {
      return (
        <NotesTab
          campaign={campaign}
          currentUserId={user?.id ?? ''}
          isGm={isGm}
          onDirtyChange={handleDirtyChange}
        />
      );
    }
    return (
      <SystemTab
        campaign={campaign}
        currentUserId={user?.id ?? ''}
        isGm={isGm}
        system={system}
        onDirtyChange={handleDirtyChange}
        onSystemChanged={(nextSys, nextCamp) => {
          setSystem(nextSys);
          if (nextCamp) setCampaign(nextCamp);
        }}
      />
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title={campaign.name}
        subtitle={
          system
            ? `${isGm ? 'Mestre' : 'Jogador'} · ${system.name}`
            : isGm
              ? 'Mestre da mesa'
              : 'Jogador'
        }
        onBack={handleSafeBack}
        right={
          <View style={styles.headerRight}>
            {modules.dice_roller ? (
              <Pressable
                onPress={() => setDiceOpen(true)}
                onLongPress={() => showHeaderHint('Dados: rolar e ver histórico da mesa')}
                accessibilityRole="button"
                accessibilityLabel="Dados da mesa"
                hitSlop={4}
                style={({ pressed }) => [styles.compactIconBtn, pressed && styles.tabPressed]}
              >
                <Dices size={18} color={colors.accentPrimary} />
                <Text style={styles.compactIconLabel}>Dados</Text>
              </Pressable>
            ) : null}
            {modules.initiative ? (
              <Pressable
                onPress={() => setInitOpen(true)}
                onLongPress={() => showHeaderHint('Turno: ordem de iniciativa da mesa')}
                accessibilityRole="button"
                accessibilityLabel="Iniciativa"
                hitSlop={4}
                style={({ pressed }) => [styles.compactIconBtn, pressed && styles.tabPressed]}
              >
                <ListOrdered size={18} color={colors.textPrimary} />
                <Text style={styles.compactIconLabel}>Turno</Text>
              </Pressable>
            ) : null}
            {isGm ? (
              <Pressable
                onPress={() => setModulesOpen(true)}
                onLongPress={() => showHeaderHint('Módulos: ligar ou desligar dados e iniciativa')}
                accessibilityRole="button"
                accessibilityLabel="Módulos da mesa"
                hitSlop={4}
                style={({ pressed }) => [styles.compactIconBtn, pressed && styles.tabPressed]}
              >
                <Settings2 size={18} color={colors.textSecondary} />
                <Text style={styles.compactIconLabel}>Módulos</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setMembersOpen(true)}
              onLongPress={() => showHeaderHint('Membros: convidar, copiar código e gerenciar a mesa')}
              accessibilityRole="button"
              accessibilityLabel="Membros e convite"
              hitSlop={4}
              style={({ pressed }) => [
                isTablet ? styles.tabletActionBtn : styles.compactIconBtn,
                pressed && styles.tabPressed,
              ]}
            >
              <Users size={18} color={colors.textPrimary} />
              <Text style={isTablet ? styles.tabletActionLabel : styles.compactIconLabel}>
                Membros
              </Text>
            </Pressable>
          </View>
        }
      />

      {headerHint ? (
        <View style={styles.hintBanner} accessibilityLiveRegion="polite">
          <Text style={styles.hintBannerText}>{headerHint}</Text>
        </View>
      ) : null}

      <View style={[styles.body, isTablet && styles.bodyTablet]}>
        {isTablet ? (
          <View style={styles.sideRail}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                styles.sideRailScroll,
                isShortLandscape && styles.sideRailScrollCompact,
              ]}
            >
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => handleSelectTab(tab.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={tab.label}
                    style={({ pressed }) => [
                      styles.railItem,
                      isShortLandscape && styles.railItemCompact,
                      active && styles.railItemActive,
                      pressed && styles.tabPressed,
                    ]}
                  >
                    {renderTabIcon(tab.id, active)}
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.railLabel,
                        isShortLandscape && styles.railLabelCompact,
                        active && styles.tabLabelActive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.content}>{renderTabBody()}</View>
      </View>

      {!isTablet ? (
        <View style={styles.bottomBar} accessibilityRole="tablist">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => handleSelectTab(tab.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.label}
                style={({ pressed }) => [
                  styles.bottomTab,
                  active && styles.bottomTabActive,
                  pressed && styles.tabPressed,
                ]}
              >
                {renderTabIcon(tab.id, active)}
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[styles.bottomLabel, active && styles.tabLabelActive]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <MembersModal
        visible={membersOpen}
        onClose={() => setMembersOpen(false)}
        campaign={campaign}
        isGm={isGm}
        currentUserId={user?.id ?? ''}
        onInviteCodeChanged={(newCode) => {
          setCampaign((prev) => ({ ...prev, invite_code: newCode }));
          emitCampaignUpdated({ id: campaign.id, invite_code: newCode });
        }}
        onCampaignUpdated={(next) => {
          setCampaign(next);
          emitCampaignUpdated({ id: next.id, name: next.name, description: next.description });
        }}
        onCampaignRemoved={(removedId) => {
          emitCampaignRemoved(removedId);
          onBack();
        }}
      />

      <DiceDrawer
        visible={diceOpen}
        onClose={() => setDiceOpen(false)}
        campaign={campaign}
        system={system}
        currentUserId={user?.id ?? ''}
        isGm={isGm}
      />

      <InitiativeDrawer
        visible={initOpen}
        onClose={() => setInitOpen(false)}
        campaign={campaign}
        isGm={isGm}
      />

      <ModulesSettingsModal
        visible={modulesOpen}
        onClose={() => setModulesOpen(false)}
        modules={modules}
        onChange={handleModulesChange}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  compactIconBtn: {
    minWidth: 46,
    height: 44,
    paddingHorizontal: 4,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  compactIconLabel: {
    fontSize: 9,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tabletActionBtn: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tabletActionLabel: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  hintBanner: {
    backgroundColor: '#262015',
    borderBottomWidth: 1,
    borderBottomColor: colors.gmBorder,
    paddingHorizontal: spacing.lg,
    paddingVertical: 6,
  },
  hintBannerText: {
    ...type.caption,
    color: colors.accentPrimary,
    fontWeight: '600',
  },
  body: {
    flex: 1,
  },
  bodyTablet: {
    flexDirection: 'row',
  },
  sideRail: {
    width: 112,
    backgroundColor: colors.bgSurface,
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
  },
  sideRailScroll: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    gap: spacing.xs,
  },
  sideRailScrollCompact: {
    paddingVertical: spacing.xs,
    gap: 4,
  },
  railItem: {
    minHeight: 60,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: spacing.xs,
  },
  railItemCompact: {
    minHeight: 46,
    gap: 2,
    paddingVertical: 4,
  },
  railItemActive: {
    backgroundColor: '#262015',
    borderWidth: 1,
    borderColor: colors.gmBorder,
  },
  railLabel: {
    ...type.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  railLabelCompact: {
    fontSize: 11,
    lineHeight: 13,
  },
  content: {
    flex: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: colors.bgSurface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  bottomTab: {
    flex: 1,
    minHeight: touchTarget.minHeight + 6,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 2,
  },
  bottomTabActive: {
    backgroundColor: '#262015',
  },
  bottomLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tabLabelActive: {
    color: colors.accentPrimary,
  },
  tabPressed: {
    opacity: 0.8,
  },
});
