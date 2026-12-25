import React, { useState, useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BookOpen,
  Compass,
  Crown,
  FileText,
  Map as MapIcon,
  Shield,
  SlidersHorizontal,
  Users,
} from 'lucide-react-native';
import { Campaign, CampaignWithRole, RpgSystem } from '../types/domain';
import { useAuth } from '../contexts/AuthContext';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { getCampaignById } from '../services/campaigns';
import { getSystemById } from '../services/systems';
import { MembersModal } from '../components/campaigns/MembersModal';
import { CharactersTab } from './tabs/CharactersTab';
import { SystemTab } from './tabs/SystemTab';
import { Badge, Button, EmptyState, ScreenHeader } from '../ui/primitives';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../theme/tokens';

export type WorkspaceTab = 'sheets' | 'board' | 'notes' | 'system';

const TABS: { id: WorkspaceTab; label: string }[] = [
  { id: 'sheets', label: 'Fichas' },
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
  const { isTablet } = useBreakpoint();

  const [campaign, setCampaign] = useState<Campaign>(initialCampaign);
  const [system, setSystem] = useState<RpgSystem | null>(null);
  const [role] = useState(initialCampaign.role);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('sheets');
  const [membersOpen, setMembersOpen] = useState(false);

  const isGm = role === 'gm';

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
        />
      );
    }
    if (activeTab === 'board') {
      return (
        <EmptyState
          icon={<Compass size={iconSize.lg} color={colors.accentPrimary} />}
          title="Quadro visual"
          description="O canvas tático em Skia com mapa, tokens, névoa e régua entra na Etapa 6."
        />
      );
    }
    if (activeTab === 'notes') {
      return (
        <EmptyState
          icon={<FileText size={iconSize.lg} color={colors.accentPrimary} />}
          title="Anotações"
          description="Notas da campanha, privadas do mestre e pessoais entram na Etapa 4."
        />
      );
    }
    return (
      <SystemTab
        campaign={campaign}
        currentUserId={user?.id ?? ''}
        isGm={isGm}
        system={system}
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
        onBack={onBack}
        right={
          <View style={styles.headerRight}>
            {isTablet ? (
              <Badge
                label={isGm ? 'Mestre' : 'Jogador'}
                tone={isGm ? 'gm' : 'player'}
                icon={
                  isGm ? (
                    <Crown size={12} color={colors.gmBadgeText} />
                  ) : (
                    <Shield size={12} color={colors.playerBadgeText} />
                  )
                }
              />
            ) : null}
            {isTablet ? (
              <Button
                label="Membros"
                variant="secondary"
                onPress={() => setMembersOpen(true)}
                icon={<Users size={iconSize.sm} color={colors.textPrimary} />}
              />
            ) : (
              <Pressable
                onPress={() => setMembersOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Membros e convite"
                hitSlop={6}
                style={({ pressed }) => [
                  styles.compactMembersBtn,
                  pressed && styles.tabPressed,
                ]}
              >
                <Users size={iconSize.md} color={colors.textPrimary} />
              </Pressable>
            )}
          </View>
        }
      />

      <View style={[styles.body, isTablet && styles.bodyTablet]}>
        {isTablet ? (
          <View style={styles.sideRail}>
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setActiveTab(tab.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={tab.label}
                  style={({ pressed }) => [
                    styles.railItem,
                    active && styles.railItemActive,
                    pressed && styles.tabPressed,
                  ]}
                >
                  {renderTabIcon(tab.id, active)}
                  <Text style={[styles.railLabel, active && styles.tabLabelActive]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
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
                onPress={() => setActiveTab(tab.id)}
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
                <Text style={[styles.bottomLabel, active && styles.tabLabelActive]}>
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
        onInviteCodeChanged={(newCode) =>
          setCampaign((prev) => ({ ...prev, invite_code: newCode }))
        }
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
  compactMembersBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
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
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    gap: spacing.xs,
  },
  railItem: {
    minHeight: 60,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: spacing.xs,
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
  },
  bottomTabActive: {
    backgroundColor: '#262015',
  },
  bottomLabel: {
    fontSize: 12,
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
