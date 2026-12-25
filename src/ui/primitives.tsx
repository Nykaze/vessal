import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { AlertTriangle, ChevronLeft } from 'lucide-react-native';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../theme/tokens';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.buttonBase,
        styles[`btn_${variant}`],
        pressed && !isDisabled && styles[`btn_${variant}_pressed`],
        isDisabled && styles.btnDisabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'primary' || variant === 'danger' ? colors.textOnAccent : colors.textPrimary}
        />
      ) : (
        <View style={styles.buttonContent}>
          {icon}
          <Text
            style={[
              styles.buttonLabel,
              variant === 'primary' && styles.buttonLabelPrimary,
              variant === 'danger' && styles.buttonLabelDanger,
              variant === 'ghost' && styles.buttonLabelGhost,
            ]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Input({
  label,
  error,
  helper,
  style,
  ...props
}: TextInputProps & {
  label?: string;
  error?: string | null;
  helper?: string;
}) {
  return (
    <View style={styles.inputGroup}>
      {label ? <Text style={styles.inputLabel}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error ? styles.inputError : null, style]}
        {...props}
      />
      {error ? <Text style={styles.inputErrorText}>{error}</Text> : null}
      {!error && helper ? <Text style={styles.inputHelperText}>{helper}</Text> : null}
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'neutral' | 'gm' | 'player' | 'danger' | 'accent';
  icon?: React.ReactNode;
}) {
  return (
    <View style={[styles.badge, styles[`badge_${tone}`]]}>
      {icon}
      <Text style={[styles.badgeText, styles[`badgeText_${tone}`]]}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIconWrap}>{icon}</View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={{ marginTop: spacing.md }} />
      ) : null}
    </View>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
            hitSlop={8}
            style={({ pressed }) => [styles.backBtn, pressed && styles.backBtnPressed]}
          >
            <ChevronLeft size={iconSize.lg} color={colors.textPrimary} />
          </Pressable>
        ) : null}
        <View style={styles.headerTitles}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

export function ConflictBanner({
  message,
  onKeepDraft,
  onReloadRemote,
}: {
  message: string;
  onKeepDraft: () => void;
  onReloadRemote: () => void;
}) {
  return (
    <View style={styles.conflictBox} accessibilityRole="alert">
      <View style={styles.conflictHeader}>
        <AlertTriangle size={iconSize.md} color={colors.warningText} />
        <Text style={styles.conflictTitle}>Conflito de edição detectado</Text>
      </View>
      <Text style={styles.conflictMessage}>{message}</Text>
      <View style={styles.conflictActions}>
        <Button label="Sobrescrever com meu rascunho" onPress={onKeepDraft} variant="primary" />
        <Button label="Descartar e recarregar" onPress={onReloadRemote} variant="secondary" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  buttonBase: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonLabel: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  buttonLabelPrimary: {
    color: colors.textOnAccent,
  },
  buttonLabelDanger: {
    color: colors.white,
  },
  buttonLabelGhost: {
    color: colors.textSecondary,
  },
  btn_primary: {
    backgroundColor: colors.accentPrimary,
  },
  btn_primary_pressed: {
    backgroundColor: colors.accentPrimaryPressed,
  },
  btn_secondary: {
    backgroundColor: colors.bgElevated,
    borderColor: colors.borderStrong,
  },
  btn_secondary_pressed: {
    opacity: 0.82,
  },
  btn_ghost: {
    backgroundColor: 'transparent',
  },
  btn_ghost_pressed: {
    backgroundColor: colors.bgElevated,
  },
  btn_danger: {
    backgroundColor: colors.dangerBg,
  },
  btn_danger_pressed: {
    opacity: 0.85,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  card: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
  },
  inputGroup: {
    gap: spacing.xs,
  },
  inputLabel: {
    ...type.label,
    color: colors.textSecondary,
  },
  input: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.textPrimary,
    ...type.body,
  },
  inputError: {
    borderColor: colors.dangerText,
  },
  inputErrorText: {
    ...type.caption,
    color: colors.dangerText,
  },
  inputHelperText: {
    ...type.caption,
    color: colors.textMuted,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badge_neutral: {
    backgroundColor: colors.bgElevated,
    borderColor: colors.borderStrong,
  },
  badge_gm: {
    backgroundColor: colors.gmBadgeBg,
    borderColor: colors.gmBorder,
  },
  badge_player: {
    backgroundColor: colors.playerBadgeBg,
    borderColor: colors.playerBorder,
  },
  badge_danger: {
    backgroundColor: colors.dangerSurface,
    borderColor: colors.dangerBorder,
  },
  badge_accent: {
    backgroundColor: '#292216',
    borderColor: colors.accentPrimary,
  },
  badgeText: {
    ...type.caption,
    fontWeight: '600',
  },
  badgeText_neutral: { color: colors.textSecondary },
  badgeText_gm: { color: colors.gmBadgeText },
  badgeText_player: { color: colors.playerBadgeText },
  badgeText_danger: { color: colors.dangerText },
  badgeText_accent: { color: colors.accentPrimary },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    gap: spacing.sm,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    ...type.heading,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptyDescription: {
    ...type.body,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 340,
  },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.bgSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    gap: spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  headerTitles: {
    flex: 1,
  },
  headerTitle: {
    ...type.title,
    color: colors.textPrimary,
  },
  headerSubtitle: {
    ...type.caption,
    color: colors.textSecondary,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  backBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnPressed: {
    backgroundColor: colors.bgElevated,
  },
  conflictBox: {
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  conflictHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  conflictTitle: {
    ...type.bodyStrong,
    color: colors.warningText,
  },
  conflictMessage: {
    ...type.caption,
    color: colors.textPrimary,
  },
  conflictActions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
