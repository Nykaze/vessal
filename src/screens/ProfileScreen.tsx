import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Camera,
  Link2,
  LogOut,
  MessageSquarePlus,
  Save,
  Trash2,
  Unlink,
  User as UserIcon,
  X,
} from 'lucide-react-native';
import { Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import {
  SOCIAL_PROVIDERS,
  SocialProvider,
  deleteMyAccount,
  getLinkedProviders,
  linkProvider,
  unlinkProvider,
  updateProfileAvatar,
  updateProfileName,
} from '../lib/auth';
import { confirmDestructive } from '../utils/confirm';
import { pickAndUploadImage } from '../services/media';
import { AssetImage } from '../components/common/AssetImage';
import { Badge, Button, Card, Input, ScreenHeader } from '../ui/primitives';
import { DISPLAY_NAME_MAX } from '../engine/bounds';
import { APP_VERSION, APP_VERSION_CODE } from '../config/appVersion';
import { colors, iconSize, radius, spacing, type } from '../theme/tokens';

export function ProfileScreen({
  onBack,
  onOpenFeedback,
}: {
  onBack: () => void;
  onOpenFeedback?: () => void;
}) {
  const { user, profile, setProfile, signOut, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [linkingProvider, setLinkingProvider] = useState<SocialProvider | null>(null);
  const [unlinkingProvider, setUnlinkingProvider] = useState<SocialProvider | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const linkedProviders = getLinkedProviders(user);

  const handlePickAvatar = async () => {
    if (!user) return;
    setUploading(true);
    setError(null);
    setFeedback(null);
    const up = await pickAndUploadImage({
      ownerId: user.id,
      campaignId: null,
      kind: 'avatar',
      visibility: 'owner',
    });
    if (up.error) {
      setUploading(false);
      setError(up.error);
      return;
    }
    if (!up.asset) {
      setUploading(false);
      return;
    }
    const res = await updateProfileAvatar(user.id, up.asset.id);
    setUploading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) setProfile(res.data);
    setFeedback('Foto de perfil atualizada.');
  };

  const handleSaveName = async () => {
    if (!user) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    const res = await updateProfileName(user.id, name);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) setProfile(res.data);
    setFeedback('Nome atualizado.');
  };

  const handleLink = async (provider: SocialProvider) => {
    setLinkingProvider(provider);
    setError(null);
    setFeedback(null);
    const res = await linkProvider(provider);
    setLinkingProvider(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    await refreshProfile();
    setFeedback('Provedor vinculado à mesma conta.');
  };

  const handleUnlink = (provider: SocialProvider, shortLabel: string) => {
    if (linkedProviders.length <= 1) {
      setError('Vincule outro provedor antes de desvincular o único método de acesso.');
      return;
    }
    confirmDestructive({
      title: `Desvincular ${shortLabel}`,
      message: `Você não poderá mais entrar usando ${shortLabel} até vincular novamente. Deseja continuar?`,
      confirmLabel: 'Desvincular',
      onConfirm: async () => {
        setUnlinkingProvider(provider);
        setError(null);
        setFeedback(null);
        const res = await unlinkProvider(provider);
        setUnlinkingProvider(null);
        if (res.error) {
          setError(res.error);
          return;
        }
        await refreshProfile();
        setFeedback(`${shortLabel} desvinculado da sua conta.`);
      },
    });
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR') {
      setDeleteError('Digite EXCLUIR para confirmar a exclusão permanente.');
      return;
    }
    setDeletingAccount(true);
    setDeleteError(null);
    const res = await deleteMyAccount();
    setDeletingAccount(false);
    if (res.error) {
      setDeleteError(res.error);
      return;
    }
    setShowDeleteModal(false);
    await signOut();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="Perfil e contas" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <Card style={styles.identityCard}>
          <View style={styles.avatarRow}>
            <Pressable
              onPress={handlePickAvatar}
              disabled={uploading}
              accessibilityRole="button"
              accessibilityLabel="Alterar foto de perfil"
              style={styles.avatarWrap}
            >
              {profile?.avatar_asset_id ? (
                <AssetImage
                  assetId={profile.avatar_asset_id}
                  thumb
                  style={styles.avatar}
                  fallback={<UserIcon size={28} color={colors.textSecondary} />}
                />
              ) : profile?.avatar_url ? (
                <Image
                  source={{ uri: profile.avatar_url }}
                  style={styles.avatar}
                  accessibilityLabel="Foto de perfil"
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <UserIcon size={28} color={colors.textSecondary} />
                </View>
              )}
              <View style={styles.cameraPill}>
                <Camera size={12} color={colors.textOnAccent} />
              </View>
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.displayName}>{profile?.display_name ?? 'Aventureiro'}</Text>
              <Text style={styles.email}>{user?.email ?? 'E-mail gerenciado pelo provedor'}</Text>
              {uploading ? <Text style={styles.providerHint}>Comprimindo e enviando...</Text> : null}
            </View>
          </View>

          <Input
            label={`Nome de exibição (${name.length}/${DISPLAY_NAME_MAX})`}
            value={name}
            onChangeText={(t) => {
              const clipped = t.slice(0, DISPLAY_NAME_MAX);
              setName(clipped);
              if (error && clipped.trim().length >= 1 && clipped.trim().length <= DISPLAY_NAME_MAX) {
                setError(null);
              }
            }}
            placeholder="Como o grupo te vê"
            maxLength={DISPLAY_NAME_MAX}
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {feedback ? <Text style={styles.successText}>{feedback}</Text> : null}

          <Button
            label="Salvar nome"
            onPress={handleSaveName}
            loading={saving}
            icon={<Save size={iconSize.md} color={colors.textOnAccent} />}
          />
        </Card>

        <Card style={styles.cardGap}>
          <Text style={styles.sectionTitle}>Contas vinculadas</Text>
          <Text style={styles.sectionDesc}>
            Vincule outro provedor para entrar na mesma conta e manter todas as suas mesas unificadas.
          </Text>

          <View style={styles.providerList}>
            {SOCIAL_PROVIDERS.map((provider) => {
              const isLinked = linkedProviders.includes(provider.id);
              const onlyMethod = isLinked && linkedProviders.length <= 1;
              return (
                <View key={provider.id} style={styles.providerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.providerName}>{provider.shortLabel}</Text>
                    <Text style={styles.providerHint}>
                      {isLinked
                        ? onlyMethod
                          ? 'Conectado (único acesso ativo)'
                          : 'Conectado a esta conta'
                        : 'Disponível para vincular'}
                    </Text>
                  </View>
                  {isLinked ? (
                    onlyMethod ? (
                      <Badge label="Vinculado" tone="player" />
                    ) : (
                      <Button
                        label="Desvincular"
                        variant="ghost"
                        loading={unlinkingProvider === provider.id}
                        onPress={() => handleUnlink(provider.id, provider.shortLabel)}
                        icon={<Unlink size={iconSize.sm} color={colors.dangerText} />}
                      />
                    )
                  ) : (
                    <Button
                      label="Vincular"
                      variant="secondary"
                      loading={linkingProvider === provider.id}
                      onPress={() => handleLink(provider.id)}
                      icon={<Link2 size={iconSize.sm} color={colors.textPrimary} />}
                    />
                  )}
                </View>
              );
            })}
          </View>
        </Card>

        {onOpenFeedback ? (
          <Card style={styles.cardGap}>
            <Text style={styles.sectionTitle}>Feedback e suporte</Text>
            <Text style={styles.sectionDesc}>
              Encontrou um bug, tem uma ideia ou quer mandar um elogio? Envie direto para o Gabriel com captura opcional.
            </Text>
            <Button
              label="Enviar feedback"
              variant="secondary"
              onPress={onOpenFeedback}
              icon={<MessageSquarePlus size={iconSize.sm} color={colors.textPrimary} />}
            />
            <Text style={styles.providerHint}>{`Versão instalada: v${APP_VERSION} (build ${APP_VERSION_CODE})`}</Text>
          </Card>
        ) : null}

        <Button
          label="Sair desta conta"
          variant="secondary"
          onPress={signOut}
          icon={<LogOut size={iconSize.md} color={colors.textPrimary} />}
        />

        <Card style={styles.dangerCard}>
          <Text style={[styles.sectionTitle, { color: colors.dangerText }]}>Excluir conta</Text>
          <Text style={styles.sectionDesc}>
            Ação permanente e irreversível: apaga seu perfil, mesas onde você é dono, fichas, anotações e imagens enviadas.
          </Text>
          <Button
            label="Excluir minha conta"
            variant="danger"
            onPress={() => {
              setDeleteConfirmText('');
              setDeleteError(null);
              setShowDeleteModal(true);
            }}
            icon={<Trash2 size={iconSize.sm} color={colors.white} />}
          />
        </Card>
      </ScrollView>

      <Modal
        visible={showDeleteModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDeleteModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={[styles.sectionTitle, { color: colors.dangerText }]}>
                Confirmar exclusão da conta
              </Text>
              <Pressable
                onPress={() => setShowDeleteModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={styles.closeBtn}
              >
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
              <Text style={styles.sectionDesc}>
                Esta ação não pode ser desfeita. Seu perfil, suas mesas (onde você é dono), fichas, anotações e arquivos serão removidos definitivamente.
              </Text>
              <Input
                label="Digite EXCLUIR para confirmar"
                value={deleteConfirmText}
                onChangeText={(t) => {
                  setDeleteConfirmText(t);
                  if (deleteError) setDeleteError(null);
                }}
                placeholder="EXCLUIR"
                autoCapitalize="characters"
                autoCorrect={false}
              />
              {deleteError ? <Text style={styles.errorText}>{deleteError}</Text> : null}
              <Button
                label="Confirmar exclusão permanente"
                variant="danger"
                loading={deletingAccount}
                disabled={deleteConfirmText.trim().toUpperCase() !== 'EXCLUIR'}
                onPress={handleConfirmDeleteAccount}
                icon={<Trash2 size={iconSize.sm} color={colors.white} />}
              />
              <Button
                label="Cancelar"
                variant="secondary"
                onPress={() => setShowDeleteModal(false)}
              />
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
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  identityCard: {
    gap: spacing.md,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatarWrap: {
    position: 'relative',
  },
  cameraPill: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: colors.accentPrimary,
    borderWidth: 2,
    borderColor: colors.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  displayName: {
    ...type.title,
    color: colors.textPrimary,
  },
  email: {
    ...type.caption,
    color: colors.textSecondary,
  },
  cardGap: {
    gap: spacing.md,
  },
  sectionTitle: {
    ...type.heading,
    color: colors.textPrimary,
  },
  sectionDesc: {
    ...type.caption,
    color: colors.textSecondary,
  },
  providerList: {
    gap: spacing.sm,
  },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  providerName: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  providerHint: {
    ...type.caption,
    color: colors.textMuted,
  },
  errorText: {
    ...type.caption,
    color: colors.dangerText,
  },
  successText: {
    ...type.caption,
    color: colors.playerBadgeText,
  },
  dangerCard: {
    gap: spacing.md,
    borderColor: colors.dangerBorder,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.bgOverlay,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalSheet: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    padding: spacing.xl,
    gap: spacing.md,
    maxHeight: '90%',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
