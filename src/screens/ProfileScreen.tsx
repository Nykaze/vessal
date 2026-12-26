import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, Link2, LogOut, MessageSquarePlus, Save, User as UserIcon } from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import {
  SOCIAL_PROVIDERS,
  SocialProvider,
  getLinkedProviders,
  linkProvider,
  updateProfileAvatar,
  updateProfileName,
} from '../lib/auth';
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
            Vincule outro provedor para entrar na mesma conta e manter todas as suas campanhas unificadas.
          </Text>

          <View style={styles.providerList}>
            {SOCIAL_PROVIDERS.map((provider) => {
              const isLinked = linkedProviders.includes(provider.id);
              return (
                <View key={provider.id} style={styles.providerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.providerName}>{provider.shortLabel}</Text>
                    <Text style={styles.providerHint}>
                      {isLinked ? 'Conectado a esta conta' : 'Disponível para vincular'}
                    </Text>
                  </View>
                  {isLinked ? (
                    <Badge label="Vinculado" tone="player" />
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
          variant="danger"
          onPress={signOut}
          icon={<LogOut size={iconSize.md} color={colors.white} />}
        />
      </ScrollView>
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
});
