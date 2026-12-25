import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sparkles, X } from 'lucide-react-native';
import { colors, radius, spacing, type } from '../../theme/tokens';

export function UpdateNoticeBanner({
  releaseNotes,
  onDismiss,
}: {
  releaseNotes: string;
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.banner, { marginTop: Math.max(insets.top, spacing.xs) }]}
      accessibilityRole="alert"
    >
      <Sparkles size={16} color={colors.accentPrimary} />
      <View style={styles.copy}>
        <Text style={styles.title}>Vessal atualizado</Text>
        <Text style={styles.notes} numberOfLines={2}>
          {releaseNotes}
        </Text>
      </View>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Fechar aviso de atualização"
        hitSlop={8}
        style={styles.closeBtn}
      >
        <X size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: '#231D12',
    borderWidth: 1,
    borderColor: colors.gmBorder,
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  title: {
    ...type.caption,
    fontWeight: '700',
    color: colors.accentPrimary,
  },
  notes: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
