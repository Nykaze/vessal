import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Calculator,
  Dices,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  Campaign,
  FieldType,
  RollPreset,
  RpgSystem,
  SystemField,
  SystemSchema,
  SystemSection,
} from '../../types/domain';
import {
  SAMPLE_SYSTEMS,
  createSystem,
  forceUpdateSystem,
  listAvailableSystems,
  updateSystemOptimistic,
} from '../../services/systems';
import { assignCampaignSystem } from '../../services/campaigns';
import { listCampaignCharacters } from '../../services/characters';
import { buildDefaultValues, evaluateSystemValues } from '../../engine/formula';
import { Badge, Button, Card, ConflictBanner, Input } from '../../ui/primitives';
import { DirtyChangeCallback, confirmDestructive } from '../../utils/confirm';
import { colors, iconSize, radius, spacing, type } from '../../theme/tokens';

const FIELD_TYPES: { id: FieldType; label: string }[] = [
  { id: 'number', label: 'Número' },
  { id: 'text', label: 'Texto' },
  { id: 'bar', label: 'Barra' },
  { id: 'checkbox', label: 'Marcação' },
  { id: 'select', label: 'Seleção' },
  { id: 'list', label: 'Lista' },
  { id: 'computed', label: 'Calculado' },
  { id: 'skill_table', label: 'Perícias' },
  { id: 'record_list', label: 'Registros' },
];

function slugifyId(text: string): string {
  const clean = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return clean || `campo_${Date.now().toString(36).slice(-4)}`;
}

function formatDateBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function SystemTab({
  campaign,
  currentUserId,
  isGm,
  system,
  onSystemChanged,
  onDirtyChange,
}: {
  campaign: Campaign;
  currentUserId: string;
  isGm: boolean;
  system: RpgSystem | null;
  onSystemChanged: (nextSystem: RpgSystem | null, nextCampaign?: Campaign) => void;
  onDirtyChange?: DirtyChangeCallback;
}) {
  const [available, setAvailable] = useState<RpgSystem[]>([]);
  const [draftName, setDraftName] = useState(system?.name ?? '');
  const [draftDesc, setDraftDesc] = useState(system?.description ?? '');
  const [draftSchema, setDraftSchema] = useState<SystemSchema>(
    system?.schema_json ?? { sections: [], rollPresets: [] }
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [targetSectionId, setTargetSectionId] = useState<string | null>(null);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<FieldType>('number');
  const [newFieldExtra, setNewFieldExtra] = useState('');
  const [newFieldRoll, setNewFieldRoll] = useState('');
  const [newFieldMin, setNewFieldMin] = useState('');
  const [newFieldMax, setNewFieldMax] = useState('');

  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [newPresetExpr, setNewPresetExpr] = useState('1d20');

  const [showBlankModal, setShowBlankModal] = useState(false);
  const [blankName, setBlankName] = useState('');
  const [blankDesc, setBlankDesc] = useState('');
  const [blankError, setBlankError] = useState<string | null>(null);

  const canEdit = isGm && (!system || system.owner_id === currentUserId);

  const loadSystems = useCallback(async () => {
    const res = await listAvailableSystems();
    if (!res.error) setAvailable(res.data);
  }, []);

  useEffect(() => {
    loadSystems();
  }, [loadSystems]);

  useEffect(() => {
    if (!dirty && system) {
      setDraftName(system.name);
      setDraftDesc(system.description);
      setDraftSchema(system.schema_json);
      setTargetSectionId((prev) =>
        prev && system.schema_json.sections.some((s) => s.id === prev)
          ? prev
          : system.schema_json.sections[0]?.id ?? null
      );
    }
  }, [system, dirty]);

  const previewEval = useMemo(() => {
    const defaults = buildDefaultValues(draftSchema);
    return evaluateSystemValues(draftSchema, defaults);
  }, [draftSchema]);

  const confirmSwitchIfNeeded = async (nextName: string, action: () => Promise<void>) => {
    if (!campaign.system_id) {
      await action();
      return;
    }
    const charsRes = await listCampaignCharacters(campaign.id);
    const count = charsRes.data.length;
    if (count > 0) {
      confirmDestructive({
        title: 'Trocar sistema da mesa',
        message: `Existem ${count} ${count === 1 ? 'ficha criada' : 'fichas criadas'} nesta mesa. Ao trocar para "${nextName}", os campos exibidos nelas mudarão para o novo molde.`,
        confirmLabel: 'Trocar sistema',
        onConfirm: action,
      });
      return;
    }
    await action();
  };

  const handleImportSample = async (templateIndex: number) => {
    const tpl = SAMPLE_SYSTEMS[templateIndex];
    if (!tpl) return;
    const existingCopy = available.find(
      (s) =>
        s.name.trim().toLowerCase() === tpl.name.trim().toLowerCase() &&
        (s.owner_id === currentUserId || s.id === system?.id)
    );
    if (existingCopy && existingCopy.id === system?.id) {
      setFeedback(`O modelo "${tpl.name}" já está ativo nesta mesa.`);
      return;
    }
    await confirmSwitchIfNeeded(tpl.name, async () => {
      setSaving(true);
      setError(null);
      setFeedback(null);
      let targetSys: RpgSystem | null = existingCopy ?? null;
      let reused = Boolean(existingCopy);
      if (!targetSys) {
        const created = await createSystem(currentUserId, tpl);
        if (created.error || !created.data) {
          setSaving(false);
          setError(created.error ?? 'Erro ao importar sistema.');
          return;
        }
        targetSys = created.data;
        reused = false;
      }
      const assigned = await assignCampaignSystem(campaign.id, targetSys.id);
      setSaving(false);
      if (assigned.error) {
        setError(assigned.error);
        return;
      }
      setDirty(false);
      setConflictMsg(null);
      setFeedback(
        reused
          ? `Modelo "${tpl.name}" reutilizado e vinculado à mesa.`
          : `Sistema "${tpl.name}" importado e vinculado à mesa.`
      );
      onSystemChanged(targetSys, assigned.data ?? undefined);
      loadSystems();
    });
  };

  const handleOpenBlankModal = () => {
    setBlankName('');
    setBlankDesc('');
    setBlankError(null);
    setShowBlankModal(true);
  };

  const handleConfirmCreateBlank = async () => {
    const cleanName = blankName.trim();
    if (!cleanName) {
      setBlankError('Informe um nome para o novo sistema antes de criar.');
      return;
    }
    setBlankError(null);
    const doCreate = async () => {
      setSaving(true);
      setError(null);
      const created = await createSystem(currentUserId, {
        name: cleanName.slice(0, 60),
        description: blankDesc.trim().slice(0, 200) || 'Molde modular criado pela mesa.',
        visibility: 'campaign',
        schema_json: {
          sections: [{ id: 'atributos', title: 'Atributos', fields: [] }],
          rollPresets: [],
        },
      });
      if (created.error || !created.data) {
        setSaving(false);
        setBlankError(created.error ?? 'Erro ao criar sistema.');
        return;
      }
      const assigned = await assignCampaignSystem(campaign.id, created.data.id);
      setSaving(false);
      if (assigned.error) {
        setBlankError(assigned.error);
        return;
      }
      setShowBlankModal(false);
      setDirty(false);
      setConflictMsg(null);
      setFeedback(`Sistema "${created.data.name}" criado e vinculado à mesa.`);
      onSystemChanged(created.data, assigned.data ?? undefined);
      loadSystems();
    };
    await confirmSwitchIfNeeded(cleanName, doCreate);
  };

  const handleAssignExisting = async (sys: RpgSystem) => {
    await confirmSwitchIfNeeded(sys.name, async () => {
      setSaving(true);
      const assigned = await assignCampaignSystem(campaign.id, sys.id);
      setSaving(false);
      if (assigned.error) {
        setError(assigned.error);
        return;
      }
      setDirty(false);
      setConflictMsg(null);
      onSystemChanged(sys, assigned.data ?? undefined);
      setFeedback(`Sistema "${sys.name}" vinculado.`);
    });
  };

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!system) return true;
    setSaving(true);
    setError(null);
    setFeedback(null);
    const res = await updateSystemOptimistic(system.id, system.version, {
      name: draftName,
      description: draftDesc,
      schema_json: draftSchema,
    });
    setSaving(false);
    if (res.conflict) {
      setConflictMsg(res.error);
      return false;
    }
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao salvar sistema.');
      return false;
    }
    setDirty(false);
    setConflictMsg(null);
    setFeedback(`Molde salvo (versão ${res.data.version}).`);
    onSystemChanged(res.data);
    return true;
  }, [system, draftName, draftDesc, draftSchema, onSystemChanged]);

  const discardDraft = useCallback(() => {
    setDirty(false);
    setConflictMsg(null);
    if (system) {
      setDraftName(system.name);
      setDraftDesc(system.description);
      setDraftSchema(system.schema_json);
    }
  }, [system]);

  useEffect(() => {
    onDirtyChange?.(dirty && canEdit, {
      save: handleSave,
      discard: discardDraft,
    });
  }, [dirty, canEdit, handleSave, discardDraft, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const handleForceOverwrite = async () => {
    if (!system) return;
    setSaving(true);
    const res = await forceUpdateSystem(system.id, {
      name: draftName,
      description: draftDesc,
      schema_json: draftSchema,
    });
    setSaving(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao sobrescrever.');
      return;
    }
    setDirty(false);
    setConflictMsg(null);
    setFeedback(`Rascunho aplicado (versão ${res.data.version}).`);
    onSystemChanged(res.data);
  };

  const handleAddSection = () => {
    const title = newSectionTitle.trim();
    if (!title) return;
    const id = slugifyId(title);
    const section: SystemSection = { id, title, fields: [] };
    setDraftSchema((prev) => ({ ...prev, sections: [...prev.sections, section] }));
    setTargetSectionId(id);
    setNewSectionTitle('');
    setDirty(true);
  };

  const handleRemoveSection = (sectionId: string) => {
    const sec = draftSchema.sections.find((s) => s.id === sectionId);
    confirmDestructive({
      title: 'Remover seção',
      message: `Remover a seção "${sec?.title ?? 'sem título'}" e todos os seus campos do molde do sistema?`,
      confirmLabel: 'Remover',
      onConfirm: () => {
        setDraftSchema((prev) => ({
          ...prev,
          sections: prev.sections.filter((s) => s.id !== sectionId),
        }));
        setDirty(true);
      },
    });
  };

  const handleAddField = () => {
    const label = newFieldLabel.trim();
    const secId = targetSectionId ?? draftSchema.sections[0]?.id;
    if (!label || !secId) return;

    const id = slugifyId(label);
    const field: SystemField = {
      id,
      label,
      type: newFieldType,
      rollExpression: newFieldRoll.trim() || undefined,
    };
    if (newFieldType === 'computed') {
      field.formula = newFieldExtra.trim() || '0';
    } else if (newFieldType === 'bar') {
      field.defaultValue = { current: 10, max: 10 };
      if (newFieldExtra.trim()) field.maxFormula = newFieldExtra.trim();
    } else if (newFieldType === 'select') {
      field.options = newFieldExtra
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (field.options.length === 0) field.options = ['Opção 1', 'Opção 2'];
      field.defaultValue = field.options[0];
    } else if (newFieldType === 'number') {
      const parsedMin = Number.parseFloat(newFieldMin.replace(',', '.'));
      const parsedMax = Number.parseFloat(newFieldMax.replace(',', '.'));
      if (Number.isFinite(parsedMin)) field.min = parsedMin;
      if (Number.isFinite(parsedMax)) field.max = parsedMax;
      field.defaultValue =
        field.min !== undefined && field.min > 0 ? field.min : 0;
    } else if (newFieldType === 'checkbox') {
      field.defaultValue = false;
    } else if (newFieldType === 'list') {
      field.defaultValue = [];
    } else {
      field.defaultValue = '';
    }

    setDraftSchema((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === secId ? { ...s, fields: [...s.fields, field] } : s
      ),
    }));
    setNewFieldLabel('');
    setNewFieldExtra('');
    setNewFieldRoll('');
    setNewFieldMin('');
    setNewFieldMax('');
    setDirty(true);
  };

  const handleRemoveField = (secId: string, fieldId: string) => {
    const sec = draftSchema.sections.find((s) => s.id === secId);
    const field = sec?.fields.find((f) => f.id === fieldId);
    confirmDestructive({
      title: 'Remover campo',
      message: `Remover o campo "${field?.label ?? fieldId}" do molde? Ele deixará de aparecer nas fichas deste sistema.`,
      confirmLabel: 'Remover',
      onConfirm: () => {
        setDraftSchema((prev) => ({
          ...prev,
          sections: prev.sections.map((s) =>
            s.id === secId
              ? { ...s, fields: s.fields.filter((f) => f.id !== fieldId) }
              : s
          ),
        }));
        setDirty(true);
      },
    });
  };

  const handleAddPreset = () => {
    const label = newPresetLabel.trim();
    const expression = newPresetExpr.trim();
    if (!label || !expression) return;
    const preset: RollPreset = {
      id: slugifyId(label),
      label,
      expression,
    };
    setDraftSchema((prev) => ({
      ...prev,
      rollPresets: [...prev.rollPresets, preset],
    }));
    setNewPresetLabel('');
    setDirty(true);
  };

  const handleRemovePreset = (presetId: string) => {
    const preset = draftSchema.rollPresets.find((p) => p.id === presetId);
    confirmDestructive({
      title: 'Remover rolagem rápida',
      message: `Remover o atalho "${preset?.label ?? presetId}" do sistema?`,
      confirmLabel: 'Remover',
      onConfirm: () => {
        setDraftSchema((prev) => ({
          ...prev,
          rollPresets: prev.rollPresets.filter((p) => p.id !== presetId),
        }));
        setDirty(true);
      },
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {conflictMsg ? (
        <ConflictBanner
          message={conflictMsg}
          onKeepDraft={handleForceOverwrite}
          onReloadRemote={() => {
            setDirty(false);
            setConflictMsg(null);
            if (system) {
              setDraftName(system.name);
              setDraftDesc(system.description);
              setDraftSchema(system.schema_json);
            }
          }}
        />
      ) : null}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {feedback ? <Text style={styles.successText}>{feedback}</Text> : null}

      {isGm ? (
        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Modelos prontos (100% dados)</Text>
          <Text style={styles.caption}>
            Qualquer campanha pode trocar de sistema sem nenhuma linha de código específica.
          </Text>
          <View style={styles.sampleGrid}>
            {SAMPLE_SYSTEMS.map((tpl, idx) => {
              const isCurrent =
                system?.name.trim().toLowerCase() === tpl.name.trim().toLowerCase();
              const hasExistingCopy = available.some(
                (s) =>
                  s.name.trim().toLowerCase() === tpl.name.trim().toLowerCase() &&
                  s.owner_id === currentUserId
              );
              return (
                <View key={tpl.name} style={styles.sampleCard}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.sampleName}>{tpl.name}</Text>
                    {isCurrent ? (
                      <Badge label="Atual" tone="player" />
                    ) : (
                      <Sparkles size={16} color={colors.accentPrimary} />
                    )}
                  </View>
                  <Text style={styles.caption}>{tpl.description}</Text>
                  <Text style={styles.originHint}>
                    {hasExistingCopy
                      ? 'Origem: Modelo pronto (sua cópia será reutilizada)'
                      : 'Origem: Modelo pronto'}
                  </Text>
                  {!isCurrent ? (
                    <Button
                      label={hasExistingCopy ? 'Reutilizar modelo' : 'Usar este modelo'}
                      variant="secondary"
                      loading={saving}
                      onPress={() => handleImportSample(idx)}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
          <Button
            label="Criar sistema em branco"
            variant="ghost"
            onPress={handleOpenBlankModal}
            icon={<Plus size={iconSize.sm} color={colors.textSecondary} />}
          />

          {available.length > 0 ? (
            <View style={styles.existingBlock}>
              <Text style={styles.subLabel}>Ou vincular um sistema já criado:</Text>
              <View style={styles.existingList}>
                {available.map((sys) => {
                  const isCurrent = system?.id === sys.id;
                  const origin =
                    sys.owner_id === currentUserId ? 'Criado por você' : 'Compartilhado';
                  const createdBr = formatDateBr(sys.created_at);
                  return (
                    <View
                      key={sys.id}
                      style={[styles.existingRow, isCurrent && styles.existingRowActive]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.sampleName} numberOfLines={1}>
                            {sys.name}
                          </Text>
                          {isCurrent ? <Badge label="Atual" tone="player" /> : null}
                        </View>
                        <Text style={styles.originHint}>
                          {createdBr ? `${origin} · ${createdBr}` : origin}
                        </Text>
                      </View>
                      {!isCurrent ? (
                        <Button
                          label="Vincular"
                          variant="secondary"
                          onPress={() => handleAssignExisting(sys)}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}
        </Card>
      ) : null}

      {!system ? (
        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Nenhum sistema vinculado</Text>
          <Text style={styles.caption}>
            {isGm
              ? 'Importe um dos modelos acima ou crie um molde em branco para liberar as fichas.'
              : 'Aguarde o mestre vincular um sistema a esta campanha.'}
          </Text>
        </Card>
      ) : (
        <>
          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Molde ativo</Text>
              <Badge label={`v${system.version}`} tone="accent" />
            </View>
            <Input
              label="Nome do sistema"
              value={draftName}
              editable={canEdit}
              onChangeText={(v) => {
                setDraftName(v);
                setDirty(true);
              }}
            />
            <Input
              label="Descrição"
              value={draftDesc}
              editable={canEdit}
              onChangeText={(v) => {
                setDraftDesc(v);
                setDirty(true);
              }}
              multiline
            />
            {canEdit ? (
              <Button
                label={dirty ? 'Salvar alterações do molde' : 'Molde salvo'}
                onPress={handleSave}
                loading={saving}
                disabled={!dirty}
                icon={<Save size={iconSize.sm} color={colors.textOnAccent} />}
              />
            ) : null}
          </Card>

          <Card style={styles.card}>
            <Text style={styles.sectionTitle}>Seções e campos</Text>

            {draftSchema.sections.map((section) => (
              <View key={section.id} style={styles.sectionBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionBoxTitle}>{section.title}</Text>
                  {canEdit ? (
                    <Pressable
                      onPress={() => handleRemoveSection(section.id)}
                      accessibilityLabel={`Remover seção ${section.title}`}
                      style={styles.smallIconBtn}
                    >
                      <Trash2 size={16} color={colors.dangerText} />
                    </Pressable>
                  ) : null}
                </View>

                {section.fields.length === 0 ? (
                  <Text style={styles.caption}>Sem campos nesta seção.</Text>
                ) : (
                  section.fields.map((field) => {
                    const typeLabel =
                      FIELD_TYPES.find((t) => t.id === field.type)?.label ?? field.type;
                    const err = previewEval.errors[field.id];
                    const previewVal =
                      field.type === 'computed'
                        ? previewEval.computed[field.id]
                        : field.type === 'bar' && field.maxFormula
                          ? previewEval.barMax[field.id]
                          : undefined;

                    return (
                      <View key={field.id} style={styles.fieldRow}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={styles.fieldTitle}>
                            {field.label}{' '}
                            <Text style={styles.fieldId}>({field.id})</Text>
                          </Text>
                          <View style={styles.fieldMeta}>
                            <Badge label={typeLabel} tone="neutral" />
                            {field.formula ? (
                              <Text style={styles.monoSmall}>= {field.formula}</Text>
                            ) : null}
                            {field.maxFormula ? (
                              <Text style={styles.monoSmall}>máx: {field.maxFormula}</Text>
                            ) : null}
                            {field.rollExpression ? (
                              <Text style={styles.monoSmall}>{field.rollExpression}</Text>
                            ) : null}
                          </View>
                          {previewVal !== undefined ? (
                            <View style={styles.previewRow}>
                              <Calculator size={13} color={colors.accentSecondary} />
                              <Text style={styles.previewText}>
                                Prévia com valores padrão: {previewVal}
                              </Text>
                            </View>
                          ) : null}
                          {err ? <Text style={styles.errorText}>{err}</Text> : null}
                        </View>
                        {canEdit ? (
                          <Pressable
                            onPress={() => handleRemoveField(section.id, field.id)}
                            accessibilityLabel={`Remover campo ${field.label}`}
                            style={styles.smallIconBtn}
                          >
                            <Trash2 size={16} color={colors.textMuted} />
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })
                )}
              </View>
            ))}

            {canEdit ? (
              <View style={styles.editorBlock}>
                <Text style={styles.subLabel}>Adicionar seção</Text>
                <View style={styles.inlineRow}>
                  <View style={{ flex: 1 }}>
                    <Input
                      placeholder="Ex.: Atributos, Magias"
                      value={newSectionTitle}
                      onChangeText={setNewSectionTitle}
                    />
                  </View>
                  <Button label="Criar" variant="secondary" onPress={handleAddSection} />
                </View>

                {draftSchema.sections.length > 0 ? (
                  <>
                    <Text style={[styles.subLabel, { marginTop: spacing.md }]}>
                      Adicionar campo
                    </Text>
                    <View style={styles.chipRow}>
                      {draftSchema.sections.map((s) => {
                        const active = (targetSectionId ?? draftSchema.sections[0].id) === s.id;
                        return (
                          <Pressable
                            key={s.id}
                            onPress={() => setTargetSectionId(s.id)}
                            style={[styles.chip, active && styles.chipActive]}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {s.title}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Input
                      label="Nome do campo"
                      placeholder="Ex.: Força, Defesa, Armas"
                      value={newFieldLabel}
                      onChangeText={setNewFieldLabel}
                    />
                    <View style={styles.chipRow}>
                      {FIELD_TYPES.map((ft) => {
                        const active = newFieldType === ft.id;
                        return (
                          <Pressable
                            key={ft.id}
                            onPress={() => setNewFieldType(ft.id)}
                            style={[styles.chip, active && styles.chipActive]}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {ft.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {newFieldType === 'number' ? (
                      <View style={styles.inlineRow}>
                        <View style={{ flex: 1 }}>
                          <Input
                            label="Mínimo (opcional)"
                            placeholder="Ex.: 0"
                            keyboardType="numeric"
                            value={newFieldMin}
                            onChangeText={setNewFieldMin}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Input
                            label="Máximo (opcional)"
                            placeholder="Ex.: 100"
                            keyboardType="numeric"
                            value={newFieldMax}
                            onChangeText={setNewFieldMax}
                          />
                        </View>
                      </View>
                    ) : null}
                    {newFieldType === 'computed' ? (
                      <Input
                        label="Fórmula (sem eval)"
                        placeholder="Ex.: floor(forca / 2) + if(armado, 2, 0)"
                        value={newFieldExtra}
                        onChangeText={setNewFieldExtra}
                        autoCapitalize="none"
                        style={type.mono}
                      />
                    ) : null}
                    {newFieldType === 'bar' ? (
                      <Input
                        label="Fórmula do máximo (opcional)"
                        placeholder="Ex.: 10 + vigor * 2"
                        value={newFieldExtra}
                        onChangeText={setNewFieldExtra}
                        autoCapitalize="none"
                        style={type.mono}
                      />
                    ) : null}
                    {newFieldType === 'select' ? (
                      <Input
                        label="Opções (separadas por vírgula)"
                        placeholder="Ex.: Centro, Porto, Subúrbio"
                        value={newFieldExtra}
                        onChangeText={setNewFieldExtra}
                      />
                    ) : null}
                    {newFieldType === 'number' || newFieldType === 'computed' ? (
                      <Input
                        label="Notação de rolagem rápida (opcional)"
                        placeholder="Ex.: 2d6 + direcao"
                        value={newFieldRoll}
                        onChangeText={setNewFieldRoll}
                        autoCapitalize="none"
                        style={type.mono}
                      />
                    ) : null}
                    <Button
                      label="Adicionar campo"
                      variant="secondary"
                      onPress={handleAddField}
                      icon={<Plus size={iconSize.sm} color={colors.textPrimary} />}
                    />
                  </>
                ) : null}
              </View>
            ) : null}
          </Card>

          <Card style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Rolagens rápidas do sistema</Text>
              <Dices size={iconSize.md} color={colors.accentPrimary} />
            </View>
            {draftSchema.rollPresets.length === 0 ? (
              <Text style={styles.caption}>Nenhum atalho cadastrado.</Text>
            ) : (
              draftSchema.rollPresets.map((p) => (
                <View key={p.id} style={styles.fieldRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldTitle}>{p.label}</Text>
                    <Text style={styles.monoSmall}>{p.expression}</Text>
                  </View>
                  {canEdit ? (
                    <Pressable
                      onPress={() => handleRemovePreset(p.id)}
                      accessibilityLabel={`Remover rolagem ${p.label}`}
                      style={styles.smallIconBtn}
                    >
                      <Trash2 size={16} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}
            {canEdit ? (
              <View style={styles.editorBlock}>
                <Input
                  label="Nome da rolagem"
                  placeholder="Ex.: Teste de fuga"
                  value={newPresetLabel}
                  onChangeText={setNewPresetLabel}
                />
                <Input
                  label="Expressão"
                  placeholder="Ex.: 2d6 + direcao"
                  value={newPresetExpr}
                  onChangeText={setNewPresetExpr}
                  autoCapitalize="none"
                  style={type.mono}
                />
                <Button label="Adicionar rolagem" variant="secondary" onPress={handleAddPreset} />
              </View>
            ) : null}
          </Card>
        </>
      )}
      <Modal
        visible={showBlankModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowBlankModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Novo sistema em branco</Text>
              <Pressable
                onPress={() => setShowBlankModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                style={styles.smallIconBtn}
              >
                <X size={iconSize.lg} color={colors.textPrimary} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
              <Input
                label="Nome do sistema"
                placeholder="Ex.: Crônicas do Asfalto"
                value={blankName}
                onChangeText={(t) => {
                  setBlankName(t);
                  if (blankError && t.trim().length > 0) setBlankError(null);
                }}
                maxLength={60}
                helper={`${blankName.length}/60`}
              />
              <Input
                label="Descrição (opcional)"
                placeholder="Resumo curto das regras ou temática"
                value={blankDesc}
                onChangeText={setBlankDesc}
                maxLength={200}
                multiline
                helper={`${blankDesc.length}/200`}
              />
              {blankError ? <Text style={styles.errorText}>{blankError}</Text> : null}
              <View style={styles.inlineRow}>
                <Button
                  label="Cancelar"
                  variant="secondary"
                  onPress={() => setShowBlankModal(false)}
                  style={{ flex: 1 }}
                />
                <Button
                  label="Criar sistema"
                  loading={saving}
                  onPress={handleConfirmCreateBlank}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
    maxWidth: 880,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    gap: spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitle: {
    ...type.heading,
    color: colors.textPrimary,
  },
  subLabel: {
    ...type.label,
    color: colors.textSecondary,
  },
  caption: {
    ...type.caption,
    color: colors.textSecondary,
  },
  sampleGrid: {
    gap: spacing.sm,
  },
  sampleCard: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sampleName: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  existingBlock: {
    gap: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  existingList: {
    gap: spacing.xs,
  },
  existingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgBase,
  },
  existingRowActive: {
    borderColor: colors.playerBorder,
    backgroundColor: '#131D1C',
  },
  originHint: {
    fontSize: 11,
    color: colors.textMuted,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
  },
  chipActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#292216',
  },
  chipText: {
    ...type.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.accentPrimary,
  },
  sectionBox: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sectionBoxTitle: {
    ...type.bodyStrong,
    color: colors.accentPrimary,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  fieldTitle: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  fieldId: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '400',
  },
  fieldMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 2,
  },
  monoSmall: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: colors.textSecondary,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  previewText: {
    ...type.caption,
    color: colors.accentSecondary,
  },
  smallIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  editorBlock: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderStrong,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
    borderColor: colors.borderStrong,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '90%',
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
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
