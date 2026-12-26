import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  BookOpen,
  Copy,
  Crown,
  KeyRound,
  LogOut,
  Pencil,
  Plus,
  Share2,
  Shield,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { CampaignWithRole } from '../types/domain';
import {
  createCampaign,
  deleteCampaign,
  joinCampaignByCode,
  leaveCampaign,
  listUserCampaigns,
  sanitizeInviteCode,
  updateCampaignDetails,
} from '../services/campaigns';
import { confirmDestructive } from '../utils/confirm';
import { useFocusEffect } from '@react-navigation/native';
import {
  subscribeCampaignRemoved,
  subscribeCampaignUpdated,
} from '../lib/campaignEvents';
import { loadOfflineCache, saveOfflineCache } from '../lib/offlineCache';
import { Badge, Button, Card, EmptyState, Input, ScreenHeader } from '../ui/primitives';
import { colors, iconSize, radius, spacing, type } from '../theme/tokens';

export function CampaignsScreen({
  onOpenCampaign,
  onOpenProfile,
}: {
  onOpenCampaign: (campaign: CampaignWithRole) => void;
  onOpenProfile: () => void;
}) {
  const { user, profile, pendingInviteCode, consumePendingInviteCode } = useAuth();
  const { isTablet, isLandscape, height } = useBreakpoint();
  const isShortLandscape = isLandscape && height < 520;

  const [campaigns, setCampaigns] = useState<CampaignWithRole[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    const cacheKey = `campaigns_${user.id}`;
    const res = await listUserCampaigns(user.id);
    setLoading(false);
    if (res.error) {
      const cached = await loadOfflineCache<CampaignWithRole[]>(cacheKey);
      if (cached && cached.data.length > 0) {
        setCampaigns(cached.data);
        setSelectedId((prev) => prev ?? cached.data[0]?.id ?? null);
        setOfflineMode(true);
        setError('Sem conexão com o servidor de casa — exibindo último cache local (somente leitura).');
        return;
      }
      setOfflineMode(false);
      setError(res.error);
      return;
    }
    setOfflineMode(false);
    setCampaigns(res.data);
    await saveOfflineCache(cacheKey, res.data);
    setSelectedId((prev) => {
      if (prev && res.data.some((c) => c.id === prev)) return prev;
      return res.data[0]?.id ?? null;
    });
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const unsubUpdate = subscribeCampaignUpdated((patch) => {
      setCampaigns((prev) =>
        prev.map((c) => (c.id === patch.id ? { ...c, ...patch } : c))
      );
    });
    const unsubRemove = subscribeCampaignRemoved((removedId) => {
      setCampaigns((prev) => prev.filter((c) => c.id !== removedId));
      setSelectedId((prev) => (prev === removedId ? null : prev));
    });
    return () => {
      unsubUpdate();
      unsubRemove();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (pendingInviteCode) {
      const code = consumePendingInviteCode();
      if (code) {
        setJoinCode(code);
        setModalError(null);
        setShowJoinModal(true);
      }
    }
  }, [pendingInviteCode, consumePendingInviteCode]);

  const handleCreate = async () => {
    setSubmitting(true);
    setModalError(null);
    const res = await createCampaign(newName, newDesc, null);
    setSubmitting(false);
    if (res.error || !res.data) {
      setModalError(res.error ?? 'Erro ao criar mesa.');
      return;
    }
    setNewName('');
    setNewDesc('');
    setShowCreateModal(false);
    await load();
    onOpenCampaign({
      ...res.data,
      role: 'gm',
      member_count: 1,
      system_name: null,
    });
  };

  const handleJoin = async () => {
    setSubmitting(true);
    setModalError(null);
    const res = await joinCampaignByCode(joinCode);
    setSubmitting(false);
    if (res.error || !res.data) {
      setModalError(res.error ?? 'Código inválido.');
      return;
    }
    setJoinCode('');
    setShowJoinModal(false);
    await load();
    const fresh = (await listUserCampaigns(user!.id)).data.find((c) => c.id === res.data!.id);
    onOpenCampaign(
      fresh ?? {
        ...res.data,
        role: 'player',
        member_count: 1,
        system_name: null,
      }
    );
  };

  const selectedCampaign = campaigns.find((c) => c.id === selectedId) ?? null;

  const headerSubtitle =
    profile?.display_name ||
    (typeof user?.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    (typeof user?.user_metadata?.name === 'string' && user.user_metadata.name.trim()) ||
    'Vessal';

  const handleOpenEdit = (c: CampaignWithRole) => {
    setEditName(c.name);
    setEditDesc(c.description);
    setModalError(null);
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    if (!selectedCampaign) return;
    setSubmitting(true);
    setModalError(null);
    const res = await updateCampaignDetails(selectedCampaign.id, editName, editDesc);
    setSubmitting(false);
    if (res.error || !res.data) {
      setModalError(res.error ?? 'Erro ao editar mesa.');
      return;
    }
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === res.data!.id
          ? { ...c, name: res.data!.name, description: res.data!.description }
          : c
      )
    );
    setShowEditModal(false);
  };

  const handleLeaveSelected = (c: CampaignWithRole) => {
    confirmDestructive({
      title: 'Sair da mesa',
      message: `Sair de "${c.name}"? Você perderá acesso até entrar novamente por convite.`,
      confirmLabel: 'Sair da mesa',
      onConfirm: async () => {
        const res = await leaveCampaign(c.id);
        if (res.error) {
          setError(res.error);
          return;
        }
        setCampaigns((prev) => prev.filter((item) => item.id !== c.id));
        setSelectedId(null);
      },
    });
  };

  const handleDeleteSelected = (c: CampaignWithRole) => {
    confirmDestructive({
      title: 'Excluir mesa permanentemente',
      message: `Excluir "${c.name}"? Todas as fichas, anotações, itens e cenas serão apagados para sempre.`,
      confirmLabel: 'Excluir mesa',
      onConfirm: async () => {
        const res = await deleteCampaign(c.id);
        if (res.error) {
          setError(res.error);
          return;
        }
        setCampaigns((prev) => prev.filter((item) => item.id !== c.id));
        setSelectedId(null);
      },
    });
  };

  const renderCampaignItem = ({ item }: { item: CampaignWithRole }) => {
    const isGm = item.role === 'gm';
    const isSelected = isTablet && item.id === selectedId;

    return (
      <Pressable
        onPress={() => {
          if (isTablet) {
            setSelectedId(item.id);
          } else {
            onOpenCampaign(item);
          }
        }}
        accessibilityRole="button"
        accessibilityLabel={`Mesa ${item.name}`}
        style={({ pressed }) => [
          styles.campaignCard,
          isSelected && styles.campaignCardSelected,
          pressed && styles.campaignCardPressed,
        ]}
      >
        <View style={styles.cardTopRow}>
          <Text style={styles.campaignName} numberOfLines={1}>
            {item.name}
          </Text>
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
        </View>
        {item.description ? (
          <Text style={styles.campaignDesc} numberOfLines={2}>
            {item.description}
          </Text>
        ) : null}
        <View style={styles.cardMetaRow}>
          <View style={styles.metaItem}>
            <BookOpen size={14} color={colors.textMuted} />
            <Text style={styles.metaText}>{item.system_name ?? 'Sem sistema vinculado'}</Text>
          </View>
          <View style={styles.metaItem}>
            <Users size={14} color={colors.textMuted} />
            <Text style={styles.metaText}>
              {item.member_count} {item.member_count === 1 ? 'membro' : 'membros'}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Mesas"
        subtitle={headerSubtitle}
        right={
          <Button
            label="Perfil"
            variant="secondary"
            onPress={onOpenProfile}
            icon={<User size={iconSize.sm} color={colors.textPrimary} />}
          />
        }
      />

      <View style={[styles.actionBar, isShortLandscape && styles.actionBarCompact]}>
        <Button
          label="Nova mesa"
          onPress={() => {
            setModalError(null);
            setShowCreateModal(true);
          }}
          style={styles.actionBtn}
          icon={<Plus size={iconSize.sm} color={colors.textOnAccent} />}
        />
        <Button
          label="Por código"
          variant="secondary"
          onPress={() => {
            setModalError(null);
            setShowJoinModal(true);
          }}
          style={styles.actionBtn}
          icon={<KeyRound size={iconSize.sm} color={colors.textPrimary} />}
        />
      </View>

      {error ? (
        <View style={[styles.errorBanner, offlineMode && styles.offlineBanner]}>
          <Text style={[styles.errorBannerText, offlineMode && styles.offlineBannerText]}>{error}</Text>
        </View>
      ) : null}

      <View style={[styles.mainArea, isTablet && styles.mainAreaTablet]}>
        <View style={isTablet ? styles.listPaneTablet : styles.listPanePhone}>
          <FlatList
            data={campaigns}
            keyExtractor={(item) => item.id}
            renderItem={renderCampaignItem}
            contentContainerStyle={
              campaigns.length === 0 ? styles.emptyContainer : styles.listContent
            }
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={load}
                tintColor={colors.accentPrimary}
              />
            }
            ListEmptyComponent={
              loading ? (
                <View style={styles.loadingState}>
                  <ActivityIndicator size="large" color={colors.accentPrimary} />
                  <Text style={styles.loadingText}>Carregando suas mesas...</Text>
                </View>
              ) : (
                <EmptyState
                  icon={<BookOpen size={iconSize.lg} color={colors.accentPrimary} />}
                  title="Nenhuma mesa por aqui"
                  description="Crie uma mesa como mestre ou entre em uma mesa existente usando o código de convite."
                  actionLabel="Criar primeira mesa"
                  onAction={() => setShowCreateModal(true)}
                />
              )
            }
          />
        </View>

        {isTablet ? (
          <View style={styles.detailPaneTablet}>
            {selectedCampaign ? (
              <ScrollView
                showsVerticalScrollIndicator
                contentContainerStyle={styles.detailScrollContent}
              >
                <Card style={styles.detailCard}>
                  <View style={styles.cardTopRow}>
                    <Text style={styles.detailTitle}>{selectedCampaign.name}</Text>
                    <Badge
                      label={selectedCampaign.role === 'gm' ? 'Mestre' : 'Jogador'}
                      tone={selectedCampaign.role === 'gm' ? 'gm' : 'player'}
                    />
                  </View>
                  <Text style={styles.detailDesc}>
                    {selectedCampaign.description || 'Sem descrição cadastrada ainda.'}
                  </Text>
                  <View style={styles.detailMetaBox}>
                    <Text style={styles.metaLabel}>Sistema vinculado</Text>
                    <Text style={styles.metaValue}>
                      {selectedCampaign.system_name ?? 'Nenhum (defina na aba Sistema)'}
                    </Text>
                  </View>
                  <View style={styles.detailMetaBox}>
                    <Text style={styles.metaLabel}>Código de convite</Text>
                    <View style={styles.inviteInlineRow}>
                      <Text style={styles.invitePreview} selectable>
                        {selectedCampaign.invite_code}
                      </Text>
                      <View style={styles.inviteInlineActions}>
                        <Pressable
                          onPress={async () => {
                            await Clipboard.setStringAsync(selectedCampaign.invite_code);
                            setCopiedCode(true);
                            setTimeout(() => setCopiedCode(false), 1800);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Copiar código de convite"
                          style={styles.inlineIconBtn}
                        >
                          <Copy size={15} color={copiedCode ? colors.playerBadgeText : colors.textPrimary} />
                          <Text style={[styles.inlineIconText, copiedCode && { color: colors.playerBadgeText }]}>
                            {copiedCode ? 'Copiado!' : 'Copiar'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={async () => {
                            await Share.share({
                              message: `Entre na mesa "${selectedCampaign.name}" no Vessal.\nCódigo: ${selectedCampaign.invite_code}\nLink: vessal://join/${selectedCampaign.invite_code}`,
                            });
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Compartilhar convite da mesa"
                          style={styles.inlineIconBtn}
                        >
                          <Share2 size={15} color={colors.accentPrimary} />
                          <Text style={styles.inlineIconText}>Enviar</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                  <View style={styles.detailMetaBox}>
                    <Text style={styles.metaLabel}>Membros</Text>
                    <Text style={styles.metaValue}>{selectedCampaign.member_count}</Text>
                  </View>
                  <Button
                    label="Abrir mesa"
                    onPress={() => onOpenCampaign(selectedCampaign)}
                    icon={<BookOpen size={iconSize.md} color={colors.textOnAccent} />}
                  />
                  <View style={styles.detailFooterActions}>
                    {selectedCampaign.role === 'gm' ? (
                      <Button
                        label="Editar mesa"
                        variant="secondary"
                        onPress={() => handleOpenEdit(selectedCampaign)}
                        style={{ flex: 1 }}
                        icon={<Pencil size={iconSize.sm} color={colors.textPrimary} />}
                      />
                    ) : null}
                    {selectedCampaign.owner_id !== user?.id ? (
                      <Button
                        label="Sair"
                        variant="secondary"
                        onPress={() => handleLeaveSelected(selectedCampaign)}
                        style={{ flex: 1 }}
                        icon={<LogOut size={iconSize.sm} color={colors.dangerText} />}
                      />
                    ) : (
                      <Button
                        label="Excluir mesa"
                        variant="danger"
                        onPress={() => handleDeleteSelected(selectedCampaign)}
                        style={{ flex: 1 }}
                        icon={<Trash2 size={iconSize.sm} color={colors.white} />}
                      />
                    )}
                  </View>
                </Card>
              </ScrollView>
            ) : loading ? (
              <View style={styles.loadingState}>
                <ActivityIndicator size="large" color={colors.accentPrimary} />
                <Text style={styles.loadingText}>Carregando detalhes das mesas...</Text>
              </View>
            ) : (
              <EmptyState
                icon={<BookOpen size={iconSize.lg} color={colors.textMuted} />}
                title="Selecione uma mesa"
                description="Escolha uma mesa na lista ao lado para ver os detalhes e abrir."
              />
            )}
          </View>
        ) : null}
      </View>

      {/* Modal: Nova Mesa */}
      <Modal
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCreateModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nova mesa</Text>
              <Pressable
                onPress={() => setShowCreateModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={styles.closeBtn}
              >
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScroll}
            >
              <Input
                label="Nome da mesa"
                value={newName}
                onChangeText={setNewName}
                placeholder="Ex.: Crônicas de Vice ou Última Natal"
                maxLength={80}
              />
              <Input
                label="Descrição (opcional)"
                value={newDesc}
                onChangeText={setNewDesc}
                placeholder="Resumo curto da mesa"
                multiline
                numberOfLines={3}
                style={{ minHeight: 84, textAlignVertical: 'top' }}
              />
              {modalError ? <Text style={styles.modalError}>{modalError}</Text> : null}
              <Button
                label="Criar mesa"
                loading={submitting}
                onPress={handleCreate}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Entrar por Código */}
      <Modal
        visible={showJoinModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowJoinModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Entrar por código</Text>
              <Pressable
                onPress={() => setShowJoinModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={styles.closeBtn}
              >
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScroll}
            >
              <Input
                label="Código de convite"
                value={joinCode}
                onChangeText={(v) => {
                  const cleaned = sanitizeInviteCode(v);
                  setJoinCode(cleaned);
                  if (modalError) setModalError(null);
                }}
                placeholder="Ex.: A7K9P2QX"
                helper="8 letras ou números fornecidos pelo mestre"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={8}
                style={styles.codeInput}
              />
              {modalError ? <Text style={styles.modalError}>{modalError}</Text> : null}
              <Button
                label="Entrar na mesa"
                loading={submitting}
                onPress={handleJoin}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
      {/* Modal: Editar Mesa */}
      <Modal
        visible={showEditModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEditModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Editar mesa</Text>
              <Pressable
                onPress={() => setShowEditModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={styles.closeBtn}
              >
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScroll}
            >
              <Input
                label="Nome da mesa"
                value={editName}
                onChangeText={(t) => {
                  setEditName(t);
                  if (modalError && t.trim()) setModalError(null);
                }}
                maxLength={80}
                helper={`${editName.length}/80`}
              />
              <Input
                label="Descrição (opcional)"
                value={editDesc}
                onChangeText={setEditDesc}
                multiline
                numberOfLines={3}
                style={{ minHeight: 84, textAlignVertical: 'top' }}
              />
              {modalError ? <Text style={styles.modalError}>{modalError}</Text> : null}
              <Button label="Salvar alterações" loading={submitting} onPress={handleSaveEdit} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  actionBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.bgBase,
  },
  actionBarCompact: {
    paddingVertical: spacing.xs,
  },
  actionBtn: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
  errorBanner: {
    margin: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSurface,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  errorBannerText: {
    ...type.caption,
    color: colors.dangerText,
  },
  offlineBanner: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
  },
  offlineBannerText: {
    color: colors.warningText,
  },
  mainArea: {
    flex: 1,
  },
  mainAreaTablet: {
    flexDirection: 'row',
  },
  listPanePhone: {
    flex: 1,
  },
  listPaneTablet: {
    width: 360,
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
  },
  detailPaneTablet: {
    flex: 1,
  },
  detailScrollContent: {
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  campaignCard: {
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  campaignCardSelected: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#1E2328',
  },
  campaignCardPressed: {
    opacity: 0.85,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  campaignName: {
    ...type.heading,
    color: colors.textPrimary,
    flex: 1,
  },
  campaignDesc: {
    ...type.caption,
    color: colors.textSecondary,
  },
  cardMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    ...type.caption,
    color: colors.textMuted,
  },
  detailCard: {
    gap: spacing.lg,
    maxWidth: 560,
  },
  detailTitle: {
    ...type.display,
    color: colors.textPrimary,
    flex: 1,
  },
  detailDesc: {
    ...type.body,
    color: colors.textSecondary,
  },
  detailMetaBox: {
    gap: 4,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  metaLabel: {
    ...type.caption,
    color: colors.textMuted,
  },
  metaValue: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  invitePreview: {
    fontFamily: 'monospace',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 2,
    color: colors.accentPrimary,
    fontVariant: ['tabular-nums'],
  },
  inviteInlineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  inviteInlineActions: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  inlineIconBtn: {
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
  inlineIconText: {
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
    maxHeight: '90%',
  },
  modalScroll: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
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
  codeInput: {
    fontFamily: 'monospace',
    fontSize: 20,
    letterSpacing: 2,
  },
  modalError: {
    ...type.caption,
    color: colors.dangerText,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
  },
  loadingText: {
    ...type.body,
    color: colors.textSecondary,
  },
  detailFooterActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
