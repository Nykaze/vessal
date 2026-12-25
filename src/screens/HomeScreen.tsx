import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookOpen, User } from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import { Badge, Button, Card, EmptyState, ScreenHeader } from '../ui/primitives';
import { colors, iconSize, spacing, type } from '../theme/tokens';

export function HomeScreen({ onOpenProfile }: { onOpenProfile: () => void }) {
  const { profile, user } = useAuth();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Campanhas"
        subtitle={profile?.display_name ?? user?.email ?? 'Sessão ativa'}
        right={
          <Button
            label="Perfil"
            variant="secondary"
            onPress={onOpenProfile}
            icon={<User size={iconSize.sm} color={colors.textPrimary} />}
          />
        }
      />
      <View style={styles.body}>
        <Card style={styles.statusCard}>
          <Badge label="Sessão autenticada" tone="player" />
          <Text style={styles.statusTitle}>Fundação pronta</Text>
          <Text style={styles.statusDesc}>
            Conectado como {profile?.display_name ?? 'Aventureiro'} ({user?.email ?? 'OAuth'}).
          </Text>
        </Card>
        <EmptyState
          icon={<BookOpen size={iconSize.lg} color={colors.accentPrimary} />}
          title="Nenhuma campanha ainda"
          description="As campanhas e convites por código entram na próxima etapa."
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  body: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  statusCard: {
    gap: spacing.sm,
  },
  statusTitle: {
    ...type.heading,
    color: colors.textPrimary,
  },
  statusDesc: {
    ...type.body,
    color: colors.textSecondary,
  },
});
