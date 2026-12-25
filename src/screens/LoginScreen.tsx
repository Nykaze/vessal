import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShieldCheck } from 'lucide-react-native';
import { AppleLogo, GoogleLogo, MicrosoftLogo, VessalMark } from '../components/icons/BrandIcons';
import { SOCIAL_PROVIDERS, SocialProvider, signInWithProvider } from '../lib/auth';
import { isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../theme/tokens';

/**
 * Tela de entrada: APENAS botões de provedores sociais.
 * Sem formulário de e-mail ou senha, conforme requisito inegociável.
 */
export function LoginScreen() {
  const { authError, clearAuthError } = useAuth();
  const { isTablet } = useBreakpoint();
  const [busyProvider, setBusyProvider] = useState<SocialProvider | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorMessage = localError ?? authError;

  const handleLogin = async (provider: SocialProvider) => {
    setLocalError(null);
    clearAuthError();
    setBusyProvider(provider);
    try {
      const { error } = await signInWithProvider(provider);
      if (error) setLocalError(error);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Erro ao conectar com o provedor.');
    } finally {
      setBusyProvider(null);
    }
  };

  const renderLogo = (provider: SocialProvider) => {
    if (provider === 'google') return <GoogleLogo size={20} />;
    if (provider === 'apple') return <AppleLogo size={20} color={colors.textPrimary} />;
    return <MicrosoftLogo size={18} />;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={[styles.container, isTablet && styles.containerTablet]}>
        <View style={[styles.brandBlock, isTablet && styles.brandBlockTablet]}>
          <VessalMark size={isTablet ? 56 : 48} />
          <Text style={styles.brandName}>Vessal</Text>
          <Text style={styles.tagline}>
            Campanhas, fichas modulares, quadro tático e anotações sincronizados para a sua mesa.
          </Text>
        </View>

        <View style={[styles.authPanel, isTablet && styles.authPanelTablet]}>
          <Text style={styles.panelTitle}>Entrar na mesa</Text>

          {!isSupabaseConfigured ? (
            <View style={styles.configNotice}>
              <Text style={styles.configNoticeText}>
                Servidor ainda não configurado neste build. Preencha EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY no arquivo .env local.
              </Text>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.providerList}>
            {SOCIAL_PROVIDERS.map((provider) => {
              const isGoogle = provider.id === 'google';
              const isBusy = busyProvider === provider.id;
              const disabled = busyProvider !== null;

              return (
                <Pressable
                  key={provider.id}
                  onPress={() => handleLogin(provider.id)}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityLabel={provider.label}
                  accessibilityState={{ disabled, busy: isBusy }}
                  style={({ pressed }) => [
                    styles.providerBtn,
                    isGoogle ? styles.googleBtn : styles.secondaryBtn,
                    pressed && !disabled && styles.providerBtnPressed,
                    disabled && !isBusy && styles.providerBtnMuted,
                  ]}
                >
                  <View style={styles.providerIconSlot}>
                    {isBusy ? (
                      <ActivityIndicator
                        size="small"
                        color={isGoogle ? colors.textOnAccent : colors.textPrimary}
                      />
                    ) : (
                      renderLogo(provider.id)
                    )}
                  </View>
                  <View style={styles.providerTextWrap}>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      style={[styles.providerLabel, isGoogle && styles.googleLabel]}
                    >
                      {provider.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.providerSubtitle, isGoogle && styles.googleSubtitle]}
                    >
                      {provider.subtitle}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.securityFootnote}>
            <ShieldCheck size={iconSize.sm} color={colors.textMuted} />
            <Text style={styles.footnoteText}>
              Sessão protegida no armazenamento seguro do aparelho. Contas com o mesmo e-mail verificado podem ser vinculadas no perfil.
            </Text>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
    gap: spacing.xxl,
  },
  containerTablet: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 56,
    paddingHorizontal: 48,
  },
  brandBlock: {
    alignItems: 'flex-start',
    gap: spacing.md,
    maxWidth: 420,
  },
  brandBlockTablet: {
    flex: 1,
    maxWidth: 380,
  },
  brandName: {
    ...type.display,
    fontSize: 36,
    lineHeight: 42,
    color: colors.textPrimary,
    letterSpacing: -0.6,
  },
  tagline: {
    ...type.body,
    color: colors.textSecondary,
    lineHeight: 23,
  },
  authPanel: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  authPanelTablet: {
    flex: 1,
    maxWidth: 400,
  },
  panelTitle: {
    ...type.title,
    color: colors.textPrimary,
  },
  configNotice: {
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  configNoticeText: {
    ...type.caption,
    color: colors.warningText,
  },
  errorBox: {
    backgroundColor: colors.dangerSurface,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorText: {
    ...type.caption,
    color: colors.dangerText,
  },
  providerList: {
    gap: spacing.md,
  },
  providerBtn: {
    minHeight: touchTarget.minHeight + 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    gap: spacing.md,
  },
  googleBtn: {
    backgroundColor: '#EDF1F5',
    borderColor: '#EDF1F5',
  },
  secondaryBtn: {
    backgroundColor: colors.bgElevated,
    borderColor: colors.borderStrong,
  },
  providerBtnPressed: {
    opacity: 0.86,
  },
  providerBtnMuted: {
    opacity: 0.5,
  },
  providerIconSlot: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerTextWrap: {
    flex: 1,
  },
  providerLabel: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  googleLabel: {
    color: colors.textOnAccent,
  },
  providerSubtitle: {
    ...type.caption,
    color: colors.textSecondary,
  },
  googleSubtitle: {
    color: '#3B4652',
  },
  securityFootnote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  footnoteText: {
    ...type.caption,
    color: colors.textMuted,
    flex: 1,
  },
});
