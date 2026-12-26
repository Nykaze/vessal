import React, { useEffect, useState, useCallback } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  Copy,
  Crown,
  LogOut,
  Pencil,
  RefreshCw,
  Share2,
  Shield,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react-native';
import { Campaign, CampaignMember } from '../../types/domain';
import {
  deleteCampaign,
  leaveCampaign,
  listCampaignMembers,
  regenerateInviteCode,
  removeMember,
  updateCampaignDetails,
  updateMemberRole,
} from '../../services/campaigns';
import { Badge, Button, Card, Input } from '../../ui/primitives';
import { confirmDestructive } from '../../utils/confirm';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

export function MembersModal({
  visible,
  onClose,
  campaign,
  isGm,
  currentUserId,
  onInviteCodeChanged,
  onCampaignUpdated,
  onCampaignRemoved,
}: {
  visible: boolean;
  onClose: () => void;
  campaign: Campaign;
  isGm: boolean;
  currentUserId: string;
  onInviteCodeChanged: (code: string) => void;
  onCampaignUpdated?: (next: Campaign) => void;
  onCampaignRemoved?: (campaignId: string) => void;
}) {
  const [members, setMembers] = useState<CampaignMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showEditForm, setShowEditForm] = useState(false);
  const [editName, setEditName] = useState(campaign.name);
  const [editDesc, setEditDesc] = useState(campaign.description);
  const [savingMeta, setSavingMeta] = useState(false);

  const isOwner = campaign.owner_id === currentUserId;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await listCampaignMembers(campaign.id);
    setLoading(false);
    if (res.error) setError(res.error);
    else setMembers(res.data);
  }, [campaign.id]);

  useEffect(() => {
    if (visible) {
      setFeedback(null);
      setShowEditForm(false);
      setEditName(campaign.name);
      setEditDesc(campaign.description);
      load();
    }
  }, [visible, campaign.name, campaign.description, load]);

  const inviteLink = `vessal://join/${campaign.invite_code}`;

  const handleCopy = async () => {
    await Clipboard.setStringAsync(campaign.invite_code);
    setFeedback('Código copiado.');
  };

  const handleShare = async () => {
    await Share.share({
      message: `Entre na mesa "${campaign.name}" no Vessal.\nCódigo: ${campaign.invite_code}\nLink: ${inviteLink}`,
    });
  };

  const handleRegenerate = () => {
    confirmDestructive({
      title: 'Gerar novo código',
      message: `O código atual (${campaign.invite_code}) deixará de funcionar imediatamente para novos convites. Deseja gerar outro?`,
      confirmLabel: 'Gerar novo',
      onConfirm: async () => {
        setError(null);
        const res = await regenerateInviteCode(campaign.id);
        if (res.error || !res.code) {
          setError(res.error ?? 'Erro ao gerar código.');
          return;
        }
        onInviteCodeChanged(res.code);
        setFeedback('Novo código gerado.');
      },
    });
  };

  const handleToggleRole = async (member: CampaignMember) => {
    const nextRole = member.role === 'gm' ? 'player' : 'gm';
    const res = await updateMemberRole(member.id, nextRole);
    if (res.error) {
      setError(res.error);
      return;
    }
    load();
  };

  const handleRemove = (member: CampaignMember) => {
    const displayName = member.profile?.display_name ?? 'este membro';
    confirmDestructive({
      title: 'Remover membro',
      message: `Remover ${displayName} da mesa? Essa pessoa perderá acesso até entrar novamente por convite.`,
      confirmLabel: 'Remover',
      onConfirm: async () => {
        const res = await removeMember(member.id);
        if (res.error) {
          setError(res.error);
          return;
        }
        load();
      },
    });
  };

  const handleSaveDetails = async () => {
    setSavingMeta(true);
    setError(null);
    const res = await updateCampaignDetails(campaign.id, editName, editDesc);
    setSavingMeta(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao atualizar mesa.');
      return;
    }
    setShowEditForm(false);
    setFeedback('Detalhes da mesa atualizados.');
    onCampaignUpdated?.(res.data);
  };

  const handleLeave = () => {
    confirmDestructive({
      title: 'Sair da mesa',
      message: `Sair de "${campaign.name}"? Você perderá acesso às fichas, notas e ao quadro até entrar novamente por convite.`,
      confirmLabel: 'Sair da mesa',
      onConfirm: async () => {
        setError(null);
        const res = await leaveCampaign(campaign.id);
        if (res.error) {
          setError(res.error);
          return;
        }
        onClose();
        onCampaignRemoved?.(campaign.id);
      },
    });
  };

  const handleDeleteTable = () => {
    confirmDestructive({
      title: 'Excluir mesa permanentemente',
      message: `Excluir "${campaign.name}"? Todas as fichas, anotações, itens e cenas desta mesa serão apagados para sempre para todos os membros.`,
      confirmLabel: 'Excluir mesa',
      onConfirm: async () => {
        setError(null);
        const res = await deleteCampaign(campaign.id);
        if (res.error) {
          setError(res.error);
          return;
        }
        onClose();
        onCampaignRemoved?.(campaign.id);
      },
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Membros e convite</Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              style={styles.closeBtn}
            >
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <FlatList
            data={members}
            keyExtractor={(item) => item.id}
            refreshing={loading}
            onRefresh={load}
            contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.lg }}
            ListHeaderComponent={
              <View style={{ gap: spacing.md, marginBottom: spacing.xs }}>
                <Card style={styles.inviteCard}>
                  <Text style={styles.inviteLabel}>Código de convite</Text>
                  <Text style={styles.inviteCode} selectable>
                    {campaign.invite_code}
                  </Text>
                  <Text style={styles.inviteLink} selectable numberOfLines={1}>
                    {inviteLink}
                  </Text>
                  <View style={styles.inviteActions}>
                    <Button
                      label="Copiar"
                      variant="secondary"
                      onPress={handleCopy}
                      style={{ flex: 1 }}
                      icon={<Copy size={iconSize.sm} color={colors.textPrimary} />}
                    />
                    <Button
                      label="Compartilhar"
                      variant="primary"
                      onPress={handleShare}
                      style={{ flex: 1 }}
                      icon={<Share2 size={iconSize.sm} color={colors.textOnAccent} />}
                    />
                  </View>
                  {isGm ? (
                    <Button
                      label="Gerar novo código"
                      variant="ghost"
                      onPress={handleRegenerate}
                      icon={<RefreshCw size={iconSize.sm} color={colors.textSecondary} />}
                    />
                  ) : null}
                </Card>

                {feedback ? <Text style={styles.feedbackText}>{feedback}</Text> : null}
                {error ? <Text style={styles.errorText}>{error}</Text> : null}

                <Text style={styles.listHeading}>
                  Grupo ({members.length})
                </Text>
              </View>
            }
            ListFooterComponent={
              <View style={styles.manageSection}>
                <Text style={styles.listHeading}>Gerenciar mesa</Text>
                {isGm ? (
                  showEditForm ? (
                    <Card style={{ gap: spacing.sm }}>
                      <Input
                        label="Nome da mesa"
                        value={editName}
                        onChangeText={setEditName}
                        maxLength={80}
                        helper={`${editName.length}/80`}
                      />
                      <Input
                        label="Descrição"
                        value={editDesc}
                        onChangeText={setEditDesc}
                        multiline
                        numberOfLines={2}
                      />
                      <View style={styles.inviteActions}>
                        <Button
                          label="Cancelar"
                          variant="secondary"
                          onPress={() => setShowEditForm(false)}
                          style={{ flex: 1 }}
                        />
                        <Button
                          label="Salvar"
                          loading={savingMeta}
                          onPress={handleSaveDetails}
                          style={{ flex: 1 }}
                        />
                      </View>
                    </Card>
                  ) : (
                    <Button
                      label="Editar nome e descrição"
                      variant="secondary"
                      onPress={() => {
                        setEditName(campaign.name);
                        setEditDesc(campaign.description);
                        setShowEditForm(true);
                      }}
                      icon={<Pencil size={iconSize.sm} color={colors.textPrimary} />}
                    />
                  )
                ) : null}

                {!isOwner ? (
                  <Button
                    label="Sair da mesa"
                    variant="secondary"
                    onPress={handleLeave}
                    icon={<LogOut size={iconSize.sm} color={colors.dangerText} />}
                  />
                ) : null}

                {isOwner ? (
                  <Button
                    label="Excluir mesa"
                    variant="danger"
                    onPress={handleDeleteTable}
                    icon={<Trash2 size={iconSize.sm} color={colors.white} />}
                  />
                ) : null}
              </View>
            }
            renderItem={({ item }) => {
              const displayName = item.profile?.display_name ?? 'Aventureiro';
              const isSelf = item.user_id === currentUserId;
              const isMemberGm = item.role === 'gm';

              return (
                <View style={styles.memberRow}>
                  <View style={styles.memberAvatar}>
                    <UserIcon size={18} color={colors.textSecondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName} numberOfLines={1}>
                      {displayName}
                      {isSelf ? ' (você)' : ''}
                    </Text>
                    <View style={{ marginTop: 4 }}>
                      <Badge
                        label={isMemberGm ? 'Mestre' : 'Jogador'}
                        tone={isMemberGm ? 'gm' : 'player'}
                        icon={
                          isMemberGm ? (
                            <Crown size={12} color={colors.gmBadgeText} />
                          ) : (
                            <Shield size={12} color={colors.playerBadgeText} />
                          )
                        }
                      />
                    </View>
                  </View>
                  {isGm && !isSelf ? (
                    <View style={styles.memberActions}>
                      <Pressable
                        onPress={() => handleToggleRole(item)}
                        accessibilityRole="button"
                        accessibilityLabel={isMemberGm ? 'Tornar jogador' : 'Promover a mestre'}
                        style={styles.iconAction}
                      >
                        <Crown
                          size={iconSize.sm}
                          color={isMemberGm ? colors.gmBadgeText : colors.textMuted}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => handleRemove(item)}
                        accessibilityRole="button"
                        accessibilityLabel="Remover membro"
                        style={styles.iconAction}
                      >
                        <Trash2 size={iconSize.sm} color={colors.dangerText} />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            }}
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
  title: {
    ...type.title,
    color: colors.textPrimary,
  },
  closeBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  inviteCard: {
    gap: spacing.sm,
  },
  inviteLabel: {
    ...type.caption,
    color: colors.textSecondary,
  },
  inviteCode: {
    fontFamily: 'monospace',
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 3,
    color: colors.accentPrimary,
    fontVariant: ['tabular-nums'],
  },
  inviteLink: {
    ...type.caption,
    color: colors.textMuted,
    fontFamily: 'monospace',
  },
  inviteActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  feedbackText: {
    ...type.caption,
    color: colors.playerBadgeText,
  },
  errorText: {
    ...type.caption,
    color: colors.dangerText,
  },
  listHeading: {
    ...type.heading,
    color: colors.textPrimary,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  memberAvatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberName: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  memberActions: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  iconAction: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageSection: {
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
});
