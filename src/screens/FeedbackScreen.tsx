import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Bug,
  Heart,
  ImagePlus,
  Lightbulb,
  MessageSquareReply,
  Send,
  X,
} from 'lucide-react-native';
import { useAuth } from '../contexts/AuthContext';
import {
  FeedbackEntry,
  FeedbackKind,
  FeedbackStatus,
  getAutoDeviceMetadata,
  getFeedbackScreenshotUrl,
  listMyFeedback,
  pickFeedbackScreenshot,
  submitFeedback,
  subscribeMyFeedback,
} from '../services/feedback';
import { Badge, Button, Card, Input, ScreenHeader } from '../ui/primitives';
import { colors, iconSize, radius, spacing, type } from '../theme/tokens';

const KIND_OPTIONS: { id: FeedbackKind; label: string }[] = [
  { id: 'bug', label: 'Bug' },
  { id: 'suggestion', label: 'Sugestão' },
  { id: 'praise', label: 'Elogio' },
];

const STATUS_META: Record<
  FeedbackStatus,
  { label: string; tone: 'neutral' | 'accent' | 'player' | 'danger' | 'gm' }
> = {
  received: { label: 'Recebido', tone: 'neutral' },
  reviewing: { label: 'Em análise', tone: 'accent' },
  resolved: { label: 'Resolvido', tone: 'player' },
  declined: { label: 'Recusado', tone: 'danger' },
};

function FeedbackThumb({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getFeedbackScreenshotUrl(path).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [path]);

  if (!url) return null;
  return <Image source={{ uri: url }} style={styles.sentThumb} resizeMode="cover" />;
}

export function FeedbackScreen({ onBack }: { onBack: () => void }) {
  const { user, profile } = useAuth();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [screenshotUri, setScreenshotUri] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [entries, setEntries] = useState<FeedbackEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const meta = getAutoDeviceMetadata();

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const res = await listMyFeedback(user.id);
    setLoading(false);
    if (!res.error) setEntries(res.data);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    load();
    return subscribeMyFeedback(user.id, load);
  }, [user, load]);

  const handlePickImage = async () => {
    setError(null);
    const res = await pickFeedbackScreenshot();
    if (res.error) setError(res.error);
    else if (res.uri) setScreenshotUri(res.uri);
  };

  const handleSubmit = async () => {
    if (!user) return;
    setSending(true);
    setError(null);
    setFeedbackMsg(null);
    const res = await submitFeedback({
      userId: user.id,
      userName: profile?.display_name ?? user.email ?? 'Jogador',
      userEmail: user.email ?? '',
      kind,
      title,
      description,
      screenshotLocalUri: screenshotUri,
    });
    setSending(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setTitle('');
    setDescription('');
    setScreenshotUri(null);
    setFeedbackMsg('Feedback enviado! Obrigado por ajudar a melhorar o Vessal.');
    if (res.data) setEntries((prev) => [res.data!, ...prev]);
  };

  const renderKindIcon = (k: FeedbackKind, active: boolean) => {
    const color = active ? colors.accentPrimary : colors.textSecondary;
    if (k === 'bug') return <Bug size={16} color={color} />;
    if (k === 'suggestion') return <Lightbulb size={16} color={color} />;
    return <Heart size={16} color={color} />;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader title="Feedback" subtitle="Fale direto com o Gabriel" onBack={onBack} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accentPrimary} />
        }
      >
        <Card style={styles.cardGap}>
          <Text style={styles.sectionTitle}>Enviar retorno</Text>

          <View style={styles.kindRow}>
            {KIND_OPTIONS.map((opt) => {
              const active = kind === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setKind(opt.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.kindChip, active && styles.kindChipActive]}
                >
                  {renderKindIcon(opt.id, active)}
                  <Text style={[styles.kindText, active && styles.kindTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Input
            label="Título"
            placeholder="Resumo em uma linha"
            value={title}
            onChangeText={setTitle}
            maxLength={120}
          />

          <Input
            label="Descrição"
            placeholder="Conte o que aconteceu, ou qual ideia você teve..."
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={4000}
            style={{ minHeight: 96, textAlignVertical: 'top' }}
          />

          {screenshotUri ? (
            <View style={styles.previewWrap}>
              <Image source={{ uri: screenshotUri }} style={styles.previewImg} resizeMode="cover" />
              <Pressable
                onPress={() => setScreenshotUri(null)}
                accessibilityLabel="Remover captura"
                style={styles.removeImgBtn}
              >
                <X size={16} color={colors.white} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={handlePickImage}
              accessibilityRole="button"
              style={styles.attachBtn}
            >
              <ImagePlus size={18} color={colors.accentPrimary} />
              <Text style={styles.attachText}>Anexar captura da galeria (opcional)</Text>
            </Pressable>
          )}

          <Text style={styles.autoMeta}>
            {`Enviado automaticamente: ${meta.appVersion} · ${meta.deviceModel} · ${meta.osInfo}`}
          </Text>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {feedbackMsg ? <Text style={styles.successText}>{feedbackMsg}</Text> : null}

          <Button
            label="Enviar feedback"
            loading={sending}
            onPress={handleSubmit}
            icon={<Send size={iconSize.sm} color={colors.textOnAccent} />}
          />
        </Card>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>{`Meus envios (${entries.length})`}</Text>
        </View>

        {entries.length === 0 && !loading ? (
          <Card>
            <Text style={styles.emptyText}>
              Você ainda não enviou nenhum feedback. Quando enviar, acompanhe o andamento e a resposta do Gabriel aqui.
            </Text>
          </Card>
        ) : (
          entries.map((item) => {
            const st = STATUS_META[item.status] ?? STATUS_META.received;
            const kindLabel =
              item.kind === 'bug' ? 'Bug' : item.kind === 'suggestion' ? 'Sugestão' : 'Elogio';
            return (
              <Card key={item.id} style={styles.entryCard}>
                <View style={styles.entryTop}>
                  <Text style={styles.entryTitle}>{item.title}</Text>
                  <Badge label={st.label} tone={st.tone} />
                </View>
                <View style={styles.entryMetaRow}>
                  <Badge label={kindLabel} tone={item.kind === 'bug' ? 'danger' : item.kind === 'suggestion' ? 'gm' : 'player'} />
                  <Text style={styles.metaText}>
                    {new Date(item.created_at).toLocaleDateString('pt-BR')}
                  </Text>
                </View>
                <Text style={styles.entryDesc}>{item.description}</Text>

                {item.screenshot_path ? <FeedbackThumb path={item.screenshot_path} /> : null}

                {item.admin_reply ? (
                  <View style={styles.replyBox}>
                    <View style={styles.replyHeader}>
                      <MessageSquareReply size={14} color={colors.accentSecondary} />
                      <Text style={styles.replyLabel}>Resposta do Gabriel</Text>
                    </View>
                    <Text style={styles.replyText}>{item.admin_reply}</Text>
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.bgBase },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  cardGap: { gap: spacing.md },
  sectionTitle: { ...type.heading, color: colors.textPrimary },
  kindRow: { flexDirection: 'row', gap: spacing.xs },
  kindChip: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
  },
  kindChipActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#292216',
  },
  kindText: { ...type.caption, fontWeight: '600', color: colors.textSecondary },
  kindTextActive: { color: colors.accentPrimary },
  attachBtn: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  attachText: { ...type.caption, color: colors.accentPrimary, fontWeight: '600' },
  previewWrap: {
    position: 'relative',
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  previewImg: { width: '100%', height: 180, backgroundColor: colors.bgBase },
  removeImgBtn: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoMeta: { fontSize: 12, color: colors.textMuted, lineHeight: 16 },
  errorText: { ...type.caption, color: colors.dangerText },
  successText: { ...type.caption, color: colors.playerBadgeText },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  emptyText: { ...type.caption, color: colors.textMuted, lineHeight: 19 },
  entryCard: { gap: spacing.sm },
  entryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  entryTitle: { ...type.bodyStrong, color: colors.textPrimary, flex: 1 },
  entryMetaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metaText: { fontSize: 12, color: colors.textMuted },
  entryDesc: { ...type.body, color: colors.textSecondary },
  sentThumb: {
    width: '100%',
    height: 150,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgBase,
  },
  replyBox: {
    backgroundColor: '#13211E',
    borderWidth: 1,
    borderColor: colors.playerBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  replyHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  replyLabel: { ...type.caption, fontWeight: '700', color: colors.accentSecondary },
  replyText: { ...type.body, color: colors.textPrimary },
});
