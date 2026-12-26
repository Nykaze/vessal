import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BookOpen,
  FileText,
  Lock,
  Plus,
  Save,
  Trash2,
  User as UserIcon,
} from 'lucide-react-native';
import { Campaign, Note, NoteScope } from '../../types/domain';
import {
  createNote,
  deleteNote,
  forceUpdateNote,
  getNoteById,
  listCampaignNotes,
  subscribeCampaignNotes,
  updateNoteOptimistic,
} from '../../services/notes';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { loadOfflineCache, saveOfflineCache } from '../../lib/offlineCache';
import { Badge, Button, ConflictBanner, EmptyState, ScreenHeader } from '../../ui/primitives';
import {
  DirtyChangeCallback,
  confirmDestructive,
  confirmUnsavedChanges,
} from '../../utils/confirm';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

export function NotesTab({
  campaign,
  currentUserId,
  isGm,
  onDirtyChange,
}: {
  campaign: Campaign;
  currentUserId: string;
  isGm: boolean;
  onDirtyChange?: DirtyChangeCallback;
}) {
  const { isTablet } = useBreakpoint();

  const [notes, setNotes] = useState<Note[]>([]);
  const [scope, setScope] = useState<NoteScope>('campaign');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [baseVersion, setBaseVersion] = useState(1);
  const [dirty, setDirty] = useState(false);

  const [saving, setSaving] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const cacheKey = `notes_${campaign.id}`;
    const res = await listCampaignNotes(campaign.id);
    setLoading(false);
    if (res.error) {
      const cached = await loadOfflineCache<Note[]>(cacheKey);
      if (cached) {
        setNotes(cached.data);
        setError('Sem conexão — exibindo anotações em cache local (somente leitura).');
        return;
      }
      setError(res.error);
      return;
    }
    setError(null);
    setNotes(res.data);
    await saveOfflineCache(cacheKey, res.data);
  }, [campaign.id]);

  useEffect(() => {
    load();
    const unsub = subscribeCampaignNotes(campaign.id, () => {
      load();
    });
    return unsub;
  }, [campaign.id, load]);

  const scopedNotes = notes.filter((n) => n.scope === scope);
  const selected = notes.find((n) => n.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    if (!dirty && selected.version !== baseVersion) {
      setDraftTitle(selected.title);
      setDraftContent(selected.content);
      setBaseVersion(selected.version);
      setConflictMsg(null);
    }
  }, [selected, dirty, baseVersion]);

  const applyOpenNote = useCallback((note: Note) => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setSelectedId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setBaseVersion(note.version);
    setDirty(false);
    setAutoSaveStatus('idle');
    setConflictMsg(null);
    setFeedback(null);
    setError(null);
  }, []);

  const canCreateInScope = scope === 'personal' || isGm;
  const canEditSelected = selected
    ? selected.scope === 'personal'
      ? selected.author_id === currentUserId
      : isGm
    : false;

  const handleCreate = async () => {
    setSaving(true);
    setError(null);
    const res = await createNote({
      campaign_id: campaign.id,
      author_id: currentUserId,
      scope,
      title:
        scope === 'gm'
          ? 'Nova nota do mestre'
          : scope === 'campaign'
            ? 'Nova nota da mesa'
            : 'Nova anotação pessoal',
      content: '',
    });
    setSaving(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao criar anotação.');
      return;
    }
    setNotes((prev) => [res.data!, ...prev]);
    applyOpenNote(res.data);
  };

  const handleSave = useCallback(async (isAuto = false): Promise<boolean> => {
    if (!selected) return true;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setSaving(true);
    if (isAuto) setAutoSaveStatus('saving');
    setError(null);
    if (!isAuto) setFeedback(null);
    const res = await updateNoteOptimistic(selected.id, baseVersion, {
      title: draftTitle,
      content: draftContent,
    });
    setSaving(false);
    if (res.conflict) {
      setConflictMsg(res.error);
      setAutoSaveStatus('error');
      return false;
    }
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao salvar anotação.');
      setAutoSaveStatus('error');
      return false;
    }
    setBaseVersion(res.data.version);
    setDirty(false);
    setConflictMsg(null);
    setAutoSaveStatus('saved');
    setFeedback(isAuto ? null : `Salvo (v${res.data.version}).`);
    setNotes((prev) => prev.map((n) => (n.id === res.data!.id ? res.data! : n)));
    return true;
  }, [selected, baseVersion, draftTitle, draftContent]);

  const discardDraft = useCallback(() => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setDirty(false);
    setAutoSaveStatus('idle');
    setConflictMsg(null);
    setError(null);
    setFeedback(null);
    if (selected) {
      setDraftTitle(selected.title);
      setDraftContent(selected.content);
      setBaseVersion(selected.version);
    }
  }, [selected]);

  // Salvamento automático com debounce (pausa se houver conflito de versão)
  useEffect(() => {
    if (!selected || !canEditSelected || !dirty || conflictMsg || saving) return;
    autoSaveTimerRef.current = setTimeout(() => {
      void handleSave(true);
    }, 1200);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [selected, canEditSelected, dirty, conflictMsg, saving, draftTitle, draftContent, handleSave]);

  useEffect(() => {
    onDirtyChange?.(dirty && canEditSelected, {
      save: () => handleSave(false),
      discard: discardDraft,
    });
  }, [dirty, canEditSelected, handleSave, discardDraft, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const openNote = async (note: Note) => {
    if (selected && note.id !== selected.id && dirty && canEditSelected) {
      const ok = await confirmUnsavedChanges({
        message: `Você tem alterações pendentes em "${draftTitle || selected.title}".`,
        onSave: () => handleSave(false),
        onDiscard: discardDraft,
      });
      if (!ok) return;
    }
    applyOpenNote(note);
  };

  const handleCloseEditor = async () => {
    if (selected && dirty && canEditSelected) {
      const ok = await confirmUnsavedChanges({
        message: `Você tem alterações pendentes em "${draftTitle || selected.title}".`,
        onSave: () => handleSave(false),
        onDiscard: discardDraft,
      });
      if (!ok) return;
    }
    setSelectedId(null);
  };

  const handleKeepDraft = async () => {
    if (!selected) return;
    setSaving(true);
    const res = await forceUpdateNote(selected.id, {
      title: draftTitle,
      content: draftContent,
    });
    setSaving(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao sobrescrever.');
      return;
    }
    setBaseVersion(res.data.version);
    setDirty(false);
    setConflictMsg(null);
    setFeedback(`Rascunho aplicado (v${res.data.version}).`);
    setNotes((prev) => prev.map((n) => (n.id === res.data!.id ? res.data! : n)));
  };

  const handleReloadRemote = async () => {
    if (!selected) return;
    const fresh = await getNoteById(selected.id);
    if (fresh) {
      openNote(fresh);
      setNotes((prev) => prev.map((n) => (n.id === fresh.id ? fresh : n)));
    }
  };

  const handleDelete = () => {
    if (!selected) return;
    const target = selected;
    confirmDestructive({
      title: 'Excluir anotação',
      message: `Excluir "${target.title}"? Esta anotação será apagada permanentemente.`,
      onConfirm: async () => {
        if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        const res = await deleteNote(target.id);
        if (res.error) {
          setError(res.error);
          return;
        }
        setDirty(false);
        setAutoSaveStatus('idle');
        setNotes((prev) => prev.filter((n) => n.id !== target.id));
        setSelectedId(null);
      },
    });
  };

  const scopeOptions: { id: NoteScope; label: string }[] = [
    { id: 'campaign', label: 'Campanha' },
    ...(isGm ? [{ id: 'gm' as NoteScope, label: 'Privado GM' }] : []),
    { id: 'personal', label: 'Pessoais' },
  ];

  const renderScopeBadge = (s: NoteScope) => {
    if (s === 'gm') {
      return <Badge label="Só GM" tone="gm" icon={<Lock size={11} color={colors.gmBadgeText} />} />;
    }
    if (s === 'campaign') {
      return <Badge label="Campanha" tone="accent" icon={<BookOpen size={11} color={colors.accentPrimary} />} />;
    }
    return <Badge label="Pessoal" tone="player" icon={<UserIcon size={11} color={colors.playerBadgeText} />} />;
  };

  const editorPane = selected ? (
    <View style={styles.editorRoot}>
      {!isTablet ? (
        <ScreenHeader
          title={draftTitle || 'Anotação'}
          subtitle={
            canEditSelected
              ? autoSaveStatus === 'saving'
                ? 'Salvando...'
                : dirty
                  ? 'Alterações pendentes'
                  : autoSaveStatus === 'saved'
                    ? 'Salvo automaticamente'
                    : 'Editável'
              : 'Somente leitura'
          }
          onBack={handleCloseEditor}
          right={
            canEditSelected ? (
              <Button
                label={dirty ? 'Salvar' : 'Salvo'}
                onPress={() => void handleSave(false)}
                loading={saving}
                disabled={!dirty}
                icon={<Save size={iconSize.sm} color={colors.textOnAccent} />}
              />
            ) : undefined
          }
        />
      ) : null}

      <ScrollView contentContainerStyle={styles.editorScroll}>
        <View style={styles.editorColumn}>
          {conflictMsg ? (
            <ConflictBanner
              message={conflictMsg}
              onKeepDraft={handleKeepDraft}
              onReloadRemote={handleReloadRemote}
            />
          ) : null}

          <View style={styles.editorMetaRow}>
            {renderScopeBadge(selected.scope)}
            <Badge label={`v${baseVersion}`} tone="neutral" />
            {canEditSelected ? (
              <Badge
                label={
                  autoSaveStatus === 'saving'
                    ? 'Salvando...'
                    : dirty
                      ? 'Não salvo'
                      : autoSaveStatus === 'saved'
                        ? 'Salvo'
                        : 'Pronto'
                }
                tone={
                  autoSaveStatus === 'error'
                    ? 'danger'
                    : dirty
                      ? 'gm'
                      : autoSaveStatus === 'saved'
                        ? 'player'
                        : 'neutral'
                }
              />
            ) : (
              <Text style={styles.readOnlyNote}>
                Somente o mestre edita notas da mesa.
              </Text>
            )}
          </View>

          <TextInput
            editable={canEditSelected}
            value={draftTitle}
            onChangeText={(t) => {
              setDraftTitle(t);
              setDirty(true);
            }}
            placeholder="Título da anotação"
            placeholderTextColor={colors.textMuted}
            style={styles.titleInput}
            maxLength={120}
          />

          <TextInput
            editable={canEditSelected}
            value={draftContent}
            onChangeText={(t) => {
              setDraftContent(t);
              setDirty(true);
            }}
            placeholder={
              canEditSelected
                ? 'Escreva aqui os detalhes, pistas, encontros ou lembretes...'
                : 'Sem conteúdo.'
            }
            placeholderTextColor={colors.textMuted}
            multiline
            textAlignVertical="top"
            style={styles.bodyInput}
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {feedback ? <Text style={styles.successText}>{feedback}</Text> : null}

          {canEditSelected ? (
            <View style={styles.editorFooter}>
              {isTablet ? (
                <Button
                  label={dirty ? 'Salvar alterações' : 'Salvo'}
                  onPress={() => void handleSave(false)}
                  loading={saving}
                  disabled={!dirty}
                  style={{ flex: 1 }}
                  icon={<Save size={iconSize.sm} color={colors.textOnAccent} />}
                />
              ) : null}
              <Button
                label="Excluir"
                variant="danger"
                onPress={handleDelete}
                icon={<Trash2 size={iconSize.sm} color={colors.white} />}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  ) : null;

  if (!isTablet && selected) {
    return editorPane!;
  }

  return (
    <View style={[styles.root, isTablet && styles.rootTablet]}>
      <View style={isTablet ? styles.listPaneTablet : styles.listPanePhone}>
        <View style={styles.toolbar}>
          <View style={styles.scopeRow}>
            {scopeOptions.map((opt) => {
              const active = scope === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setScope(opt.id)}
                  style={[styles.scopeChip, active && styles.scopeChipActive]}
                >
                  <Text style={[styles.scopeText, active && styles.scopeTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {canCreateInScope ? (
            <Button
              label="Nova anotação"
              loading={saving}
              onPress={handleCreate}
              icon={<Plus size={iconSize.sm} color={colors.textOnAccent} />}
            />
          ) : (
            <Text style={styles.caption}>
              Apenas o mestre cria ou edita anotações da campanha.
            </Text>
          )}
        </View>

        <FlatList
          data={scopedNotes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={
            scopedNotes.length === 0 ? styles.emptyWrap : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={load}
              tintColor={colors.accentPrimary}
            />
          }
          renderItem={({ item }) => {
            const active = isTablet && item.id === selectedId;
            return (
              <Pressable
                onPress={() => openNote(item)}
                style={[styles.noteCard, active && styles.noteCardActive]}
              >
                <Text style={styles.noteTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.notePreview} numberOfLines={2}>
                  {item.content || 'Sem conteúdo ainda.'}
                </Text>
                <View style={styles.noteMeta}>{renderScopeBadge(item.scope)}</View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            !loading ? (
              <EmptyState
                icon={<FileText size={iconSize.lg} color={colors.accentPrimary} />}
                title="Nenhuma anotação aqui"
                description={
                  scope === 'gm'
                    ? 'Use este espaço para segredos, ganchos e encontros visíveis só para você.'
                    : scope === 'personal'
                      ? 'Anotações privadas que nem o mestre nem outros jogadores podem ler.'
                      : 'Resumo e informações compartilhadas com toda a mesa.'
                }
              />
            ) : undefined
          }
        />
      </View>

      {isTablet ? (
        <View style={styles.detailPaneTablet}>
          {editorPane ?? (
            <EmptyState
              icon={<FileText size={iconSize.lg} color={colors.textMuted} />}
              title="Selecione uma anotação"
              description="Escolha uma nota na lista ao lado para ler ou editar."
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  rootTablet: {
    flexDirection: 'row',
  },
  listPanePhone: {
    flex: 1,
  },
  listPaneTablet: {
    width: 320,
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
  },
  detailPaneTablet: {
    flex: 1,
  },
  toolbar: {
    padding: spacing.md,
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  scopeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  scopeChip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
  },
  scopeChipActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#292216',
  },
  scopeText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  scopeTextActive: {
    color: colors.accentPrimary,
  },
  listContent: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  emptyWrap: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  noteCard: {
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  noteCardActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#20242A',
  },
  noteTitle: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  notePreview: {
    ...type.caption,
    color: colors.textSecondary,
  },
  noteMeta: {
    marginTop: 4,
  },
  editorRoot: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  editorScroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  editorColumn: {
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
    gap: spacing.md,
  },
  editorMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  readOnlyNote: {
    ...type.caption,
    color: colors.textMuted,
  },
  titleInput: {
    ...type.title,
    color: colors.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderStrong,
    paddingVertical: spacing.sm,
  },
  bodyInput: {
    ...type.body,
    color: colors.textPrimary,
    lineHeight: 24,
    minHeight: 280,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  editorFooter: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  caption: {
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
