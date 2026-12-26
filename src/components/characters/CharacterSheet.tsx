import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ChevronDown,
  ChevronUp,
  Dices,
  Eye,
  EyeOff,
  Info,
  Minus,
  Plus,
  Save,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react-native';
import {
  BarValue,
  Character,
  CharacterVisibility,
  RpgSystem,
  SkillEntryValue,
  SystemField,
} from '../../types/domain';
import { evaluateSystemValues, isBarValue, isSectionApplicable } from '../../engine/formula';
import {
  buildFieldLabelMap,
  explainFormulaHuman,
  explainRollExpressionHuman,
  formatRollHuman,
  humanizeIdentifier,
} from '../../engine/formulaExplain';
import {
  BAR_MAX,
  BAR_MIN,
  SKILL_OTHER_MAX,
  SKILL_OTHER_MIN,
  clampNumberWithNotice,
  evaluateBarBounds,
  getFieldBounds,
} from '../../engine/bounds';
import { rollDiceExpression, DiceRollResult } from '../../engine/dice';
import {
  deleteCharacter,
  forceUpdateCharacter,
  getCharacterById,
  updateCharacterOptimistic,
} from '../../services/characters';
import { recordDiceRoll } from '../../services/diceRolls';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { Badge, Button, Card, ConflictBanner, Input, ScreenHeader } from '../../ui/primitives';
import { DirtyChangeCallback, confirmDestructive } from '../../utils/confirm';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';

const VISIBILITY_OPTIONS: { id: CharacterVisibility; label: string }[] = [
  { id: 'gm_only', label: 'Só GM' },
  { id: 'owner', label: 'Dono + GM' },
  { id: 'campaign', label: 'Toda a mesa' },
];

export function CharacterSheet({
  character,
  system,
  currentUserId,
  isGm,
  onBack,
  onUpdated,
  onDeleted,
  onRolled,
  onDirtyChange,
  avatarSlot,
  inventorySlot,
}: {
  character: Character;
  system: RpgSystem | null;
  currentUserId: string;
  isGm: boolean;
  onBack?: () => void;
  onUpdated: (next: Character) => void;
  onDeleted: (id: string) => void;
  onRolled?: (result: DiceRollResult) => void;
  onDirtyChange?: DirtyChangeCallback;
  avatarSlot?: React.ReactNode;
  inventorySlot?: (evaluatedScope: Record<string, number>) => React.ReactNode;
}) {
  const { isTablet } = useBreakpoint();

  const [name, setName] = useState(character.name);
  const [visibility, setVisibility] = useState<CharacterVisibility>(character.visibility);
  const [values, setValues] = useState<Record<string, unknown>>(character.values_json ?? {});
  const [baseVersion, setBaseVersion] = useState(character.version);
  const [dirty, setDirty] = useState(false);

  const [saving, setSaving] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastRoll, setLastRoll] = useState<{
    result: DiceRollResult;
    label: string;
    detail: string;
  } | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [listDrafts, setListDrafts] = useState<Record<string, string>>({});
  const [skillQueries, setSkillQueries] = useState<Record<string, string>>({});
  const [fieldWarnings, setFieldWarnings] = useState<Record<string, string | null>>({});

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionsContainerY = useRef(0);
  const sectionOffsets = useRef<Record<string, number>>({});
  const [activeAnchorId, setActiveAnchorId] = useState<string>('topo');

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const canEdit = isGm || (character.owner_id === currentUserId && character.type === 'pc');

  // Se o registro remoto mudou e o usuário NÃO tem rascunho pendente, sincroniza automaticamente
  useEffect(() => {
    if (!dirty && character.version !== baseVersion) {
      setName(character.name);
      setVisibility(character.visibility);
      setValues(character.values_json ?? {});
      setBaseVersion(character.version);
      setConflictMsg(null);
    }
  }, [character, dirty, baseVersion]);

  useEffect(() => {
    setName(character.name);
    setVisibility(character.visibility);
    setValues(character.values_json ?? {});
    setBaseVersion(character.version);
    setDirty(false);
    setConflictMsg(null);
    setFeedback(null);
    setError(null);
    setLastRoll(null);
    setExpandedIds({});
    setActiveAnchorId('topo');
    sectionOffsets.current = {};
  }, [character.id]);

  const evaluated = useMemo(() => {
    if (!system) return { scope: {}, computed: {}, barMax: {}, errors: {} };
    return evaluateSystemValues(system.schema_json, values, character.type);
  }, [system, values, character.type]);

  const applicableSections = useMemo(() => {
    if (!system) return [];
    return system.schema_json.sections.filter((section) =>
      isSectionApplicable(section, character.type)
    );
  }, [system, character.type]);

  const sectionAnchors = useMemo(() => {
    const items: { id: string; label: string }[] = [{ id: 'topo', label: 'Topo' }];
    for (const sec of applicableSections) {
      items.push({ id: sec.id, label: sec.title.replace(/\s*\(\d+\)\s*$/, '') });
    }
    if (inventorySlot) {
      items.push({ id: 'inventario', label: 'Inventário' });
    }
    return items;
  }, [applicableSections, inventorySlot]);

  const scrollToAnchor = (anchorId: string) => {
    setActiveAnchorId(anchorId);
    if (anchorId === 'topo') {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    const y = sectionOffsets.current[anchorId];
    if (typeof y === 'number') {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
    }
  };

  const fieldLabels = useMemo(() => {
    if (!system) return {};
    return buildFieldLabelMap(system.schema_json, character.type);
  }, [system, character.type]);

  const setFieldValue = (fieldId: string, val: unknown) => {
    setValues((prev) => ({ ...prev, [fieldId]: val }));
    setDirty(true);
    setFeedback(null);
  };

  const handleSave = useCallback(async (): Promise<boolean> => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    const res = await updateCharacterOptimistic(character.id, baseVersion, {
      name: name.trim() || character.name,
      visibility: isGm ? visibility : character.visibility,
      values_json: values,
    });
    setSaving(false);
    if (res.conflict) {
      setConflictMsg(res.error);
      return false;
    }
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao salvar ficha.');
      return false;
    }
    setBaseVersion(res.data.version);
    setDirty(false);
    setConflictMsg(null);
    setFeedback(`Salvo (v${res.data.version}).`);
    onUpdated(res.data);
    return true;
  }, [character.id, character.name, character.visibility, baseVersion, name, isGm, visibility, values, onUpdated]);

  const discardDraft = useCallback(() => {
    setName(character.name);
    setVisibility(character.visibility);
    setValues(character.values_json ?? {});
    setBaseVersion(character.version);
    setDirty(false);
    setConflictMsg(null);
    setError(null);
    setFeedback(null);
  }, [character]);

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

  const handleKeepDraft = async () => {
    setSaving(true);
    const res = await forceUpdateCharacter(character.id, {
      name: name.trim() || character.name,
      visibility: isGm ? visibility : character.visibility,
      values_json: values,
    });
    setSaving(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Erro ao sobrescrever ficha.');
      return;
    }
    setBaseVersion(res.data.version);
    setDirty(false);
    setConflictMsg(null);
    setFeedback(`Rascunho aplicado (v${res.data.version}).`);
    onUpdated(res.data);
  };

  const handleReloadRemote = async () => {
    const fresh = await getCharacterById(character.id);
    if (fresh) {
      setName(fresh.name);
      setVisibility(fresh.visibility);
      setValues(fresh.values_json ?? {});
      setBaseVersion(fresh.version);
      setDirty(false);
      setConflictMsg(null);
      onUpdated(fresh);
    }
  };

  const handleRoll = async (
    expr: string,
    displayLabel: string,
    extraModifierParts?: string[]
  ) => {
    try {
      const result = rollDiceExpression(expr, evaluated.scope);
      const detail = formatRollHuman(
        result,
        evaluated.scope,
        fieldLabels,
        extraModifierParts
      );
      setLastRoll({ result, label: displayLabel, detail });
      await recordDiceRoll({
        campaignId: character.campaign_id,
        userId: currentUserId,
        characterId: character.id,
        characterName: name,
        result,
        displayLabel,
        displayDetail: detail,
        gmOnly: isGm && character.visibility === 'gm_only',
      });
      onRolled?.(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro na rolagem.');
    }
  };

  const handleDelete = () => {
    confirmDestructive({
      title: 'Excluir ficha',
      message: `Excluir a ficha "${name || character.name}"? Todos os dados desta ficha serão perdidos permanentemente.`,
      onConfirm: async () => {
        const res = await deleteCharacter(character.id);
        if (res.error) setError(res.error);
        else onDeleted(character.id);
      },
    });
  };

  const renderField = (field: SystemField, compact = false) => {
    const raw = values[field.id] ?? field.defaultValue;

    if (field.type === 'number') {
      const num = Number(raw ?? 0);
      const bounds = getFieldBounds(field);
      const warning = fieldWarnings[field.id];
      const rollExplainOpen = Boolean(expandedIds[`roll_${field.id}`]);
      const rollHelpText =
        field.rollExpression && rollExplainOpen
          ? explainRollExpressionHuman(field.rollExpression, evaluated.scope, fieldLabels)
          : null;

      const applyNumberValue = (nextVal: number) => {
        const checked = clampNumberWithNotice(
          nextVal,
          bounds.min,
          bounds.max,
          field.label,
          field.unit
        );
        setFieldValue(field.id, checked.value);
        setFieldWarnings((prev) => ({
          ...prev,
          [field.id]: checked.warning,
        }));
      };

      if (compact) {
        return (
          <View key={field.id} style={styles.attrCompactCard}>
            {field.rollExpression ? (
              <Pressable
                onPress={() => toggleExpanded(`roll_${field.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`Como funciona ${field.label}`}
                style={styles.attrCompactHeader}
              >
                <Text style={styles.attrCompactLabel} numberOfLines={1}>
                  {field.label}
                </Text>
                <Info size={13} color={rollExplainOpen ? colors.accentPrimary : colors.textMuted} />
              </Pressable>
            ) : (
              <Text style={styles.attrCompactLabel} numberOfLines={1}>
                {field.label}
              </Text>
            )}

            <View style={styles.attrCompactStepper}>
              <Pressable
                disabled={!canEdit || num <= bounds.min}
                onPress={() => applyNumberValue(num - 1)}
                style={[styles.attrCompactBtn, (!canEdit || num <= bounds.min) && styles.btnDisabledDim]}
                accessibilityLabel={`Diminuir ${field.label}`}
              >
                <Minus size={16} color={colors.textPrimary} />
              </Pressable>
              <TextInput
                editable={canEdit}
                keyboardType="numeric"
                value={String(num)}
                onChangeText={(t) => {
                  if (t.trim() === '' || t.trim() === '-') return;
                  const parsed = Number.parseFloat(t.replace(',', '.'));
                  if (!Number.isFinite(parsed)) {
                    setFieldWarnings((prev) => ({
                      ...prev,
                      [field.id]: `${field.label}: digite um número entre ${bounds.min} e ${bounds.max}.`,
                    }));
                    return;
                  }
                  applyNumberValue(parsed);
                }}
                accessibilityLabel={field.label}
                style={styles.attrCompactValue}
              />
              <Pressable
                disabled={!canEdit || num >= bounds.max}
                onPress={() => applyNumberValue(num + 1)}
                style={[styles.attrCompactBtn, (!canEdit || num >= bounds.max) && styles.btnDisabledDim]}
                accessibilityLabel={`Aumentar ${field.label}`}
              >
                <Plus size={16} color={colors.textPrimary} />
              </Pressable>
            </View>

            {warning ? <Text style={styles.warningText}>{warning}</Text> : null}

            {field.rollExpression ? (
              <Pressable
                onPress={() => handleRoll(field.rollExpression!, field.label)}
                accessibilityRole="button"
                accessibilityLabel={`Rolar ${field.label}`}
                style={styles.attrCompactRollBtn}
              >
                <Dices size={14} color={colors.gmBadgeText} />
                <Text style={styles.attrCompactRollText}>Rolar</Text>
              </Pressable>
            ) : null}

            {rollHelpText ? (
              <Text style={styles.explainText}>{rollHelpText}</Text>
            ) : null}
          </View>
        );
      }

      return (
        <View key={field.id} style={styles.fieldCard}>
          <View style={styles.fieldHeaderRow}>
            {field.rollExpression ? (
              <Pressable
                onPress={() => toggleExpanded(`roll_${field.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`Como funciona ${field.label}`}
                style={styles.labelInfoRow}
              >
                <Text style={styles.fieldLabel}>{field.label}</Text>
                <Info size={14} color={rollExplainOpen ? colors.accentPrimary : colors.textMuted} />
              </Pressable>
            ) : (
              <Text style={styles.fieldLabel}>{field.label}</Text>
            )}
            {field.rollExpression ? (
              <Pressable
                onPress={() => handleRoll(field.rollExpression!, field.label)}
                accessibilityRole="button"
                accessibilityLabel={`Rolar ${field.label}`}
                style={styles.rollChip}
              >
                <Dices size={14} color={colors.accentPrimary} />
                <Text style={styles.rollChipText}>Rolar</Text>
              </Pressable>
            ) : null}
          </View>
          {rollHelpText ? (
            <View style={styles.explainBox}>
              <Text style={styles.explainText}>{rollHelpText}</Text>
            </View>
          ) : null}
          <View style={styles.stepperRow}>
            <Pressable
              disabled={!canEdit || num <= bounds.min}
              onPress={() => applyNumberValue(num - 1)}
              style={[styles.stepperBtn, (!canEdit || num <= bounds.min) && styles.btnDisabledDim]}
              accessibilityLabel={`Diminuir ${field.label}`}
            >
              <Minus size={18} color={colors.textPrimary} />
            </Pressable>
            <TextInput
              editable={canEdit}
              keyboardType="numeric"
              value={String(num)}
              onChangeText={(t) => {
                if (t.trim() === '' || t.trim() === '-') return;
                const parsed = Number.parseFloat(t.replace(',', '.'));
                if (!Number.isFinite(parsed)) {
                  setFieldWarnings((prev) => ({
                    ...prev,
                    [field.id]: `${field.label}: digite um número entre ${bounds.min} e ${bounds.max}.`,
                  }));
                  return;
                }
                applyNumberValue(parsed);
              }}
              style={styles.stepperValue}
            />
            <Pressable
              disabled={!canEdit || num >= bounds.max}
              onPress={() => applyNumberValue(num + 1)}
              style={[styles.stepperBtn, (!canEdit || num >= bounds.max) && styles.btnDisabledDim]}
              accessibilityLabel={`Aumentar ${field.label}`}
            >
              <Plus size={18} color={colors.textPrimary} />
            </Pressable>
          </View>
          {warning ? <Text style={styles.warningText}>{warning}</Text> : null}
        </View>
      );
    }

    if (field.type === 'bar') {
      const bar: BarValue = isBarValue(raw)
        ? { current: Number(raw.current) || 0, max: Number(raw.max) || 0 }
        : { current: 0, max: 10 };
      const maxVal = field.maxFormula ? (evaluated.barMax[field.id] ?? bar.max) : bar.max;
      const pct = maxVal > 0 ? Math.max(0, Math.min(100, (bar.current / maxVal) * 100)) : 0;
      const maxOpen = Boolean(expandedIds[`barmax_${field.id}`]);
      const barCheck = evaluateBarBounds(bar.current, maxVal, field.label);
      const barWarning = fieldWarnings[field.id] ?? (bar.current > maxVal ? barCheck.warning : null);

      const applyBarValue = (nextCur: number, nextMax: number) => {
        const res = evaluateBarBounds(nextCur, nextMax, field.label);
        setFieldValue(field.id, { current: res.current, max: res.max });
        setFieldWarnings((prev) => ({ ...prev, [field.id]: res.warning }));
      };

      return (
        <View key={field.id} style={styles.fieldCard}>
          {field.maxFormula ? (
            <Pressable
              onPress={() => toggleExpanded(`barmax_${field.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`Como é calculado o máximo de ${field.label}`}
              style={styles.fieldHeaderRow}
            >
              <View style={styles.labelInfoRow}>
                <Text style={styles.fieldLabel}>{field.label}</Text>
                <Info size={14} color={maxOpen ? colors.accentPrimary : colors.textMuted} />
              </View>
              <Text style={styles.barNumbers}>
                {bar.current} / {maxVal}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.fieldHeaderRow}>
              <Text style={styles.fieldLabel}>{field.label}</Text>
              <Text style={styles.barNumbers}>
                {bar.current} / {maxVal}
              </Text>
            </View>
          )}
          {field.maxFormula && maxOpen ? (
            <View style={styles.explainBox}>
              <Text style={styles.explainText}>
                {`Máximo ${maxVal}: ${explainFormulaHuman(field.maxFormula, evaluated.scope, fieldLabels).summary}`}
              </Text>
            </View>
          ) : null}
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${pct}%` }]} />
          </View>
          <View style={styles.stepperRow}>
            <Pressable
              disabled={!canEdit || bar.current <= BAR_MIN}
              onPress={() => applyBarValue(bar.current - 1, maxVal)}
              style={[styles.stepperBtn, (!canEdit || bar.current <= BAR_MIN) && styles.btnDisabledDim]}
              accessibilityLabel={`Reduzir ${field.label}`}
            >
              <Minus size={18} color={colors.textPrimary} />
            </Pressable>
            <TextInput
              editable={canEdit}
              keyboardType="numeric"
              value={String(bar.current)}
              onChangeText={(t) => {
                if (t.trim() === '') return;
                const parsed = Number.parseInt(t, 10);
                if (!Number.isFinite(parsed)) {
                  setFieldWarnings((prev) => ({
                    ...prev,
                    [field.id]: `${field.label}: use um número entre ${BAR_MIN} e ${BAR_MAX}.`,
                  }));
                  return;
                }
                applyBarValue(parsed, maxVal);
              }}
              style={styles.stepperValue}
            />
            {!field.maxFormula ? (
              <TextInput
                editable={canEdit}
                keyboardType="numeric"
                value={String(bar.max)}
                onChangeText={(t) => {
                  if (t.trim() === '') return;
                  const parsed = Number.parseInt(t, 10);
                  if (!Number.isFinite(parsed)) {
                    setFieldWarnings((prev) => ({
                      ...prev,
                      [field.id]: `${field.label} (máximo): use um número entre ${BAR_MIN} e ${BAR_MAX}.`,
                    }));
                    return;
                  }
                  applyBarValue(bar.current, parsed);
                }}
                accessibilityLabel={`Máximo de ${field.label}`}
                style={[styles.stepperValue, styles.maxInput]}
              />
            ) : null}
            <Pressable
              disabled={!canEdit || bar.current >= BAR_MAX}
              onPress={() => applyBarValue(bar.current + 1, maxVal)}
              style={[styles.stepperBtn, (!canEdit || bar.current >= BAR_MAX) && styles.btnDisabledDim]}
              accessibilityLabel={`Aumentar ${field.label}`}
            >
              <Plus size={18} color={colors.textPrimary} />
            </Pressable>
          </View>
          {barWarning ? <Text style={styles.warningText}>{barWarning}</Text> : null}
          {!field.maxFormula ? (
            <Text style={styles.monoTiny}>Atual / Máximo editáveis (0 a {BAR_MAX})</Text>
          ) : null}
        </View>
      );
    }

    if (field.type === 'computed') {
      const val = evaluated.computed[field.id] ?? 0;
      const err = evaluated.errors[field.id];
      const isOpen = Boolean(expandedIds[field.id]);
      const explanation = isOpen
        ? explainFormulaHuman(field.formula ?? '', evaluated.scope, fieldLabels).summary
        : null;

      return (
        <Pressable
          key={field.id}
          onPress={() => toggleExpanded(field.id)}
          accessibilityRole="button"
          accessibilityLabel={field.label}
          style={[styles.fieldCard, styles.computedCard]}
        >
          <View style={styles.fieldHeaderRow}>
            <View style={styles.labelInfoRow}>
              <Text style={styles.fieldLabel}>{field.label}</Text>
              {isOpen ? (
                <ChevronUp size={16} color={colors.playerBadgeText} />
              ) : (
                <ChevronDown size={16} color={colors.textMuted} />
              )}
            </View>
            <View style={styles.computedRight}>
              <Text style={styles.computedValue}>{val}</Text>
              {field.rollExpression ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    handleRoll(field.rollExpression!, field.label);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Rolar ${field.label}`}
                  style={styles.rollChip}
                >
                  <Dices size={14} color={colors.accentPrimary} />
                  <Text style={styles.rollChipText}>Rolar</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          {isOpen && explanation ? (
            <View style={styles.explainBox}>
              <Text style={styles.explainText}>{explanation}</Text>
            </View>
          ) : null}
          {err ? <Text style={styles.errorText}>{err}</Text> : null}
        </Pressable>
      );
    }

    if (field.type === 'checkbox') {
      const checked = Boolean(raw);
      return (
        <View key={field.id} style={[styles.fieldCard, styles.checkboxRow]}>
          <Text style={styles.fieldLabel}>{field.label}</Text>
          <Switch
            value={checked}
            disabled={!canEdit}
            onValueChange={(v) => setFieldValue(field.id, v)}
            trackColor={{ false: colors.bgBase, true: colors.accentSecondary }}
            thumbColor={checked ? colors.textPrimary : colors.textSecondary}
          />
        </View>
      );
    }

    if (field.type === 'select') {
      const selected = String(raw ?? '');
      return (
        <View key={field.id} style={styles.fieldCard}>
          <Text style={styles.fieldLabel}>{field.label}</Text>
          <View style={styles.optionRow}>
            {(field.options ?? []).map((opt) => {
              const active = opt === selected;
              return (
                <Pressable
                  key={opt}
                  disabled={!canEdit}
                  onPress={() => setFieldValue(field.id, opt)}
                  style={[styles.optionChip, active && styles.optionChipActive]}
                >
                  <Text style={[styles.optionText, active && styles.optionTextActive]}>
                    {opt}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      );
    }

    if (field.type === 'list') {
      const items = Array.isArray(raw) ? raw.map(String) : [];
      const draftItem = listDrafts[field.id] ?? '';
      return (
        <View key={field.id} style={styles.fieldCard}>
          <Text style={styles.fieldLabel}>{field.label}</Text>
          {items.length === 0 ? (
            <Text style={styles.caption}>Nenhum item.</Text>
          ) : (
            items.map((item, idx) => (
              <View key={`${field.id}-${idx}`} style={styles.listItemRow}>
                <Text style={styles.listItemText}>{item}</Text>
                {canEdit ? (
                  <Pressable
                    onPress={() =>
                      setFieldValue(
                        field.id,
                        items.filter((_, i) => i !== idx)
                      )
                    }
                    accessibilityLabel={`Remover ${item}`}
                    style={styles.smallRemoveBtn}
                  >
                    <Trash2 size={15} color={colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
          {canEdit ? (
            <View style={styles.addListRow}>
              <TextInput
                placeholder="Novo item..."
                placeholderTextColor={colors.textMuted}
                value={draftItem}
                onChangeText={(t) =>
                  setListDrafts((prev) => ({ ...prev, [field.id]: t }))
                }
                style={styles.addListInput}
              />
              <Button
                label="Adicionar"
                variant="secondary"
                onPress={() => {
                  const clean = draftItem.trim();
                  if (!clean) return;
                  setFieldValue(field.id, [...items, clean]);
                  setListDrafts((prev) => ({ ...prev, [field.id]: '' }));
                }}
              />
            </View>
          ) : null}
        </View>
      );
    }

    if (field.type === 'skill_table') {
      const skills = field.skills ?? [];
      const trainingOpts = field.trainingOptions ?? [
        { label: '—', value: 0 },
        { label: '+5', value: 5 },
      ];
      const map =
        typeof raw === 'object' && raw !== null
          ? (raw as Record<string, SkillEntryValue>)
          : {};
      const query = (skillQueries[field.id] ?? '').trim().toLowerCase();
      const filteredSkills = query
        ? skills.filter((sk) => sk.label.toLowerCase().includes(query))
        : skills;
      const rollTpl = field.rollTemplate ?? 'dpool({attr}, 20) + bonus';

      return (
        <View key={field.id} style={styles.skillTableWrap}>
          <Input
            placeholder="Buscar perícia..."
            value={skillQueries[field.id] ?? ''}
            onChangeText={(t) => setSkillQueries((prev) => ({ ...prev, [field.id]: t }))}
          />
          {filteredSkills.length === 0 && query ? (
            <View style={styles.emptySearchBox}>
              <Text style={styles.caption}>
                {`Nenhuma perícia encontrada para "${skillQueries[field.id]}".`}
              </Text>
              <Button
                label="Limpar busca"
                variant="secondary"
                onPress={() => setSkillQueries((prev) => ({ ...prev, [field.id]: '' }))}
              />
            </View>
          ) : null}
          {filteredSkills.map((sk) => {
            const entry = map[sk.id] ?? { training: 0, other: 0 };
            const training = Number(entry.training) || 0;
            const other = Number(entry.other) || 0;
            const totalBonus = training + other;
            const attrLabel = humanizeIdentifier(sk.attribute, fieldLabels);
            const attrShort = attrLabel.slice(0, 3).toUpperCase();
            const expr = rollTpl
              .replace(/\{attr\}/g, sk.attribute)
              .replace(/\bbonus\b/g, String(totalBonus));
            const skillOpen = Boolean(expandedIds[`skill_${sk.id}`]);
            const extraSkillParts: string[] = [];
            if (training !== 0 || other !== 0) {
              if (training !== 0) {
                extraSkillParts.push(`${training > 0 ? '+' : '−'}${Math.abs(training)} de treinamento`);
              }
              if (other !== 0) {
                extraSkillParts.push(`${other > 0 ? '+' : '−'}${Math.abs(other)} de outros`);
              }
            }

            const updateEntry = (patch: Partial<SkillEntryValue>) => {
              setFieldValue(field.id, {
                ...map,
                [sk.id]: { training, other, ...patch },
              });
            };

            return (
              <View key={sk.id} style={styles.skillRow}>
                <View style={styles.skillTopRow}>
                  <Pressable
                    onPress={() => toggleExpanded(`skill_${sk.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Como funciona ${sk.label}`}
                    style={{ flex: 1, gap: 3 }}
                  >
                    <View style={styles.labelInfoRow}>
                      <Text style={styles.skillName}>{sk.label}</Text>
                      <Info size={13} color={skillOpen ? colors.accentPrimary : colors.textMuted} />
                    </View>
                    <View style={styles.skillTags}>
                      <Badge label={attrShort} tone="neutral" />
                      {sk.trainedOnly ? <Badge label="Treinada" tone="accent" /> : null}
                      {sk.loadPenalty ? <Badge label="Carga" tone="gm" /> : null}
                    </View>
                  </Pressable>
                  <Text style={styles.skillBonus}>
                    {totalBonus >= 0 ? `+${totalBonus}` : String(totalBonus)}
                  </Text>
                  <Pressable
                    onPress={() => handleRoll(expr, sk.label, extraSkillParts)}
                    accessibilityRole="button"
                    accessibilityLabel={`Rolar ${sk.label}`}
                    style={styles.skillRollBtn}
                  >
                    <Dices size={16} color={colors.textOnAccent} />
                    <Text style={styles.skillRollText}>Rolar</Text>
                  </Pressable>
                </View>

                {skillOpen ? (
                  <View style={styles.explainBox}>
                    <Text style={styles.explainText}>
                      {explainRollExpressionHuman(
                        expr,
                        evaluated.scope,
                        fieldLabels,
                        extraSkillParts.length > 0 ? extraSkillParts : ['+0 de treinamento']
                      )}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.skillControlsRow}>
                  <View style={styles.trainingGroup}>
                    {trainingOpts.map((opt) => {
                      const active = training === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          disabled={!canEdit}
                          onPress={() => updateEntry({ training: opt.value })}
                          style={[styles.trainingChip, active && styles.trainingChipActive]}
                        >
                          <Text style={[styles.trainingText, active && styles.trainingTextActive]}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    editable={canEdit}
                    keyboardType="numeric"
                    value={String(other)}
                    onChangeText={(t) => {
                      if (t.trim() === '' || t.trim() === '-') return;
                      const parsed = Number.parseInt(t, 10);
                      if (!Number.isFinite(parsed)) return;
                      const checked = clampNumberWithNotice(
                        parsed,
                        SKILL_OTHER_MIN,
                        SKILL_OTHER_MAX,
                        `Outros (${sk.label})`
                      );
                      updateEntry({ other: checked.value });
                      setFieldWarnings((prev) => ({
                        ...prev,
                        [`skill_other_${sk.id}`]: checked.warning,
                      }));
                    }}
                    accessibilityLabel={`Outros bônus de ${sk.label}`}
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                    style={styles.skillOtherInput}
                  />
                </View>
                {fieldWarnings[`skill_other_${sk.id}`] ? (
                  <Text style={styles.warningText}>{fieldWarnings[`skill_other_${sk.id}`]}</Text>
                ) : null}
              </View>
            );
          })}
        </View>
      );
    }

    if (field.type === 'record_list') {
      const records = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
      const columns = field.columns ?? [];

      const updateRecord = (idx: number, colId: string, val: unknown) => {
        const next = records.map((rec, i) => (i === idx ? { ...rec, [colId]: val } : rec));
        setFieldValue(field.id, next);
      };

      const addRecord = () => {
        const blank: Record<string, unknown> = {};
        for (const col of columns) {
          blank[col.id] = col.type === 'select' ? col.options?.[0] ?? '' : col.type === 'number' ? 0 : '';
        }
        setFieldValue(field.id, [...records, blank]);
      };

      return (
        <View key={field.id} style={styles.recordListWrap}>
          {records.length === 0 ? (
            <Text style={styles.caption}>Nenhum registro adicionado.</Text>
          ) : (
            records.map((rec, idx) => (
              <View key={`${field.id}-rec-${idx}`} style={styles.recordCard}>
                <View style={styles.recordHeader}>
                  <Text style={styles.recordTitle}>
                    {String(rec[columns[0]?.id ?? 'nome'] ?? '').trim() || `Registro ${idx + 1}`}
                  </Text>
                  {canEdit ? (
                    <Pressable
                      onPress={() =>
                        setFieldValue(
                          field.id,
                          records.filter((_, i) => i !== idx)
                        )
                      }
                      style={styles.smallRemoveBtn}
                      accessibilityLabel="Remover registro"
                    >
                      <Trash2 size={16} color={colors.dangerText} />
                    </Pressable>
                  ) : null}
                </View>

                {columns.map((col) => {
                  const val = rec[col.id];
                  if (col.type === 'select') {
                    const selected = String(val ?? col.options?.[0] ?? '');
                    return (
                      <View key={col.id} style={{ gap: 4 }}>
                        <Text style={styles.subLabel}>{col.label}</Text>
                        <View style={styles.optionRow}>
                          {(col.options ?? []).map((opt) => {
                            const active = selected === opt;
                            return (
                              <Pressable
                                key={opt}
                                disabled={!canEdit}
                                onPress={() => updateRecord(idx, col.id, opt)}
                                style={[styles.optionChip, active && styles.optionChipActive]}
                              >
                                <Text style={[styles.optionText, active && styles.optionTextActive]}>
                                  {opt}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    );
                  }
                  if (col.type === 'roll') {
                    const expr = String(val ?? '').trim();
                    const recName =
                      String(rec[columns[0]?.id ?? 'nome'] ?? '').trim() || `Registro ${idx + 1}`;
                    return (
                      <View key={col.id} style={styles.recordRollRow}>
                        <View style={{ flex: 1 }}>
                          <Input
                            label={col.label}
                            editable={canEdit}
                            value={String(val ?? '')}
                            placeholder={col.placeholder}
                            autoCapitalize="none"
                            onChangeText={(t) => updateRecord(idx, col.id, t)}
                          />
                        </View>
                        {expr ? (
                          <Pressable
                            onPress={() => handleRoll(expr, `${recName} · ${col.label}`)}
                            style={styles.recordRollBtn}
                            accessibilityLabel={`Rolar ${col.label}`}
                          >
                            <Dices size={16} color={colors.textOnAccent} />
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  }
                  return (
                    <Input
                      key={col.id}
                      label={col.label}
                      editable={canEdit}
                      multiline={col.type === 'multiline'}
                      keyboardType={col.type === 'number' ? 'numeric' : 'default'}
                      value={String(val ?? '')}
                      placeholder={col.placeholder}
                      onChangeText={(t) =>
                        updateRecord(
                          idx,
                          col.id,
                          col.type === 'number' ? Number.parseFloat(t) || 0 : t
                        )
                      }
                    />
                  );
                })}
              </View>
            ))
          )}
          {canEdit ? (
            <Button
              label={`Adicionar em ${field.label}`}
              variant="secondary"
              onPress={addRecord}
              icon={<Plus size={iconSize.sm} color={colors.textPrimary} />}
            />
          ) : null}
        </View>
      );
    }

    // text
    return (
      <View key={field.id} style={styles.fieldCard}>
        <Input
          label={field.label}
          editable={canEdit}
          multiline={field.multiline}
          value={String(raw ?? '')}
          onChangeText={(t) => setFieldValue(field.id, t)}
        />
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {onBack ? (
        <ScreenHeader
          title={name}
          subtitle={
            character.type === 'monster'
              ? 'Monstro'
              : character.type === 'npc'
                ? 'NPC'
                : 'Personagem'
          }
          onBack={onBack}
          right={
            canEdit ? (
              <Button
                label={dirty ? 'Salvar' : 'Salvo'}
                onPress={handleSave}
                loading={saving}
                disabled={!dirty}
                icon={<Save size={iconSize.sm} color={colors.textOnAccent} />}
              />
            ) : undefined
          }
        />
      ) : null}

      {lastRoll ? (
        <View style={styles.stickyRollWrap}>
          <Card style={styles.rollResultCard}>
            <View style={styles.fieldHeaderRow}>
              <Text style={styles.rollLabelText} numberOfLines={1}>
                {lastRoll.label}
              </Text>
              <View style={styles.rollHeaderRight}>
                <Text style={styles.rollTotal}>{lastRoll.result.total}</Text>
                <Pressable
                  onPress={() => setLastRoll(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Fechar rolagem"
                  style={styles.rollCloseBtn}
                >
                  <X size={16} color={colors.textSecondary} />
                </Pressable>
              </View>
            </View>
            <Text style={styles.caption}>{lastRoll.detail}</Text>
          </Card>
        </View>
      ) : null}

      {sectionAnchors.length > 2 ? (
        <View style={styles.anchorBarWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.anchorBar}
          >
            {sectionAnchors.map((a) => {
              const active = activeAnchorId === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => scrollToAnchor(a.id)}
                  style={[styles.anchorChip, active && styles.anchorChipActive]}
                >
                  <Text style={[styles.anchorText, active && styles.anchorTextActive]}>
                    {a.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        scrollEventThrottle={64}
        onScroll={(e) => {
          const curY = e.nativeEvent.contentOffset.y + 24;
          let matched = 'topo';
          for (const a of sectionAnchors) {
            if (a.id === 'topo') continue;
            const y = sectionOffsets.current[a.id];
            if (typeof y === 'number' && curY >= y) matched = a.id;
          }
          if (matched !== activeAnchorId) setActiveAnchorId(matched);
        }}
      >
        {conflictMsg ? (
          <ConflictBanner
            message={conflictMsg}
            onKeepDraft={handleKeepDraft}
            onReloadRemote={handleReloadRemote}
          />
        ) : null}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {feedback ? <Text style={styles.successText}>{feedback}</Text> : null}

        <Card style={styles.topCard}>
          <View style={styles.identityRow}>
            {avatarSlot ?? (
              <View style={styles.avatarPlaceholder}>
                <UserIcon size={26} color={colors.textSecondary} />
              </View>
            )}
            <View style={{ flex: 1, gap: spacing.xs }}>
              <Input
                label="Nome da ficha"
                editable={canEdit}
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  setDirty(true);
                }}
              />
              <View style={styles.badgeRow}>
                <Badge
                  label={
                    character.type === 'monster'
                      ? 'Monstro'
                      : character.type === 'npc'
                        ? 'NPC'
                        : 'Jogador'
                  }
                  tone={character.type === 'pc' ? 'player' : 'gm'}
                />
                <Badge
                  label={`v${baseVersion}`}
                  tone="neutral"
                />
                {character.visibility === 'gm_only' ? (
                  <Badge
                    label="Só GM"
                    tone="gm"
                    icon={<EyeOff size={12} color={colors.gmBadgeText} />}
                  />
                ) : character.visibility === 'campaign' ? (
                  <Badge
                    label="Toda a mesa"
                    tone="accent"
                    icon={<Eye size={12} color={colors.accentPrimary} />}
                  />
                ) : null}
              </View>
            </View>
          </View>

          {isGm ? (
            <View style={styles.visibilityBlock}>
              <Text style={styles.subLabel}>Visibilidade da ficha</Text>
              <View style={styles.optionRow}>
                {VISIBILITY_OPTIONS.map((opt) => {
                  const active = visibility === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        setVisibility(opt.id);
                        setDirty(true);
                      }}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {!onBack && canEdit ? (
            <Button
              label={dirty ? 'Salvar alterações' : 'Ficha salva'}
              onPress={handleSave}
              loading={saving}
              disabled={!dirty}
              icon={<Save size={iconSize.sm} color={colors.textOnAccent} />}
            />
          ) : null}
        </Card>

        {system && system.schema_json.rollPresets.length > 0 ? (() => {
          const presets = system.schema_json.rollPresets.filter(
            (p) => !p.appliesTo || p.appliesTo.length === 0 || p.appliesTo.includes(character.type)
          );
          if (presets.length === 0) return null;
          return (
            <Card style={styles.cardGap}>
              <Text style={styles.sectionTitle}>Rolagens rápidas</Text>
              <View style={styles.optionRow}>
                {presets.map((preset) => (
                  <Pressable
                    key={preset.id}
                    onPress={() => handleRoll(preset.expression, preset.label)}
                    style={styles.presetBtn}
                  >
                    <Dices size={15} color={colors.accentPrimary} />
                    <Text style={styles.presetLabel}>{preset.label}</Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          );
        })() : null}

        {!system ? (
          <Card>
            <Text style={styles.caption}>
              Nenhum sistema vinculado à mesa ainda. Configure o molde na aba Sistema.
            </Text>
          </Card>
        ) : (
          <View
            style={isTablet ? styles.sectionsGridTablet : styles.sectionsList}
            onLayout={(e) => {
              sectionsContainerY.current = e.nativeEvent.layout.y;
            }}
          >
            {applicableSections.map((section) => {
                if (section.layout === 'chips') {
                  return (
                    <View
                      key={section.id}
                      style={isTablet ? styles.sectionCardTabletWrap : undefined}
                      onLayout={(e) => {
                        sectionOffsets.current[section.id] =
                          sectionsContainerY.current + e.nativeEvent.layout.y;
                      }}
                    >
                      <Card style={styles.sectionCard}>
                        <Text style={styles.sectionTitle}>{section.title}</Text>
                        <View style={styles.conditionWrap}>
                          {section.fields.map((field) => {
                            const active = Boolean(values[field.id] ?? field.defaultValue);
                            return (
                              <Pressable
                                key={field.id}
                                disabled={!canEdit}
                                onPress={() => setFieldValue(field.id, !active)}
                                style={[styles.conditionChip, active && styles.conditionChipActive]}
                              >
                                <Text style={[styles.conditionText, active && styles.conditionTextActive]}>
                                  {field.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </Card>
                    </View>
                  );
                }

                if (section.layout === 'grid') {
                  return (
                    <View
                      key={section.id}
                      style={isTablet ? styles.sectionCardTabletWrap : undefined}
                      onLayout={(e) => {
                        sectionOffsets.current[section.id] =
                          sectionsContainerY.current + e.nativeEvent.layout.y;
                      }}
                    >
                      <Card style={styles.sectionCard}>
                        <Text style={styles.sectionTitle}>{section.title}</Text>
                        <View style={styles.attrGrid}>
                          {section.fields.map((field) => (
                            <View key={field.id} style={styles.attrGridCell}>
                              {renderField(field, true)}
                            </View>
                          ))}
                        </View>
                      </Card>
                    </View>
                  );
                }

                return (
                  <View
                    key={section.id}
                    style={isTablet ? styles.sectionCardTabletWrap : undefined}
                    onLayout={(e) => {
                      sectionOffsets.current[section.id] =
                        sectionsContainerY.current + e.nativeEvent.layout.y;
                    }}
                  >
                    <Card style={styles.sectionCard}>
                      <Text style={styles.sectionTitle}>{section.title}</Text>
                      <View style={styles.fieldsWrap}>
                        {section.fields.map((f) => renderField(f, false))}
                      </View>
                    </Card>
                  </View>
                );
              })}
          </View>
        )}

        {inventorySlot ? (
          <View
            onLayout={(e) => {
              sectionOffsets.current.inventario = e.nativeEvent.layout.y;
            }}
          >
            {inventorySlot(evaluated.scope)}
          </View>
        ) : null}

        {canEdit ? (
          <Button
            label="Excluir ficha"
            variant="danger"
            onPress={handleDelete}
            icon={<Trash2 size={iconSize.sm} color={colors.white} />}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  topCard: {
    gap: spacing.md,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 4,
  },
  visibilityBlock: {
    gap: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  subLabel: {
    ...type.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  cardGap: {
    gap: spacing.sm,
  },
  sectionsList: {
    gap: spacing.lg,
  },
  sectionsGridTablet: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.lg,
  },
  sectionCard: {
    gap: spacing.md,
  },
  sectionCardTablet: {
    gap: spacing.md,
    width: '48%',
    flexGrow: 1,
    minWidth: 300,
  },
  sectionCardTabletWrap: {
    width: '48%',
    flexGrow: 1,
    minWidth: 300,
  },
  anchorBarWrap: {
    backgroundColor: colors.bgSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  anchorBar: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    gap: spacing.xs,
    flexDirection: 'row',
  },
  anchorChip: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anchorChipActive: {
    backgroundColor: '#292216',
    borderColor: colors.accentPrimary,
  },
  anchorText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  anchorTextActive: {
    color: colors.accentPrimary,
  },
  emptySearchBox: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  sectionTitle: {
    ...type.heading,
    color: colors.accentPrimary,
  },
  fieldsWrap: {
    gap: spacing.sm,
  },
  fieldCard: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  computedCard: {
    borderColor: colors.playerBorder,
    backgroundColor: '#131D1C',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  fieldLabel: {
    ...type.bodyStrong,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  monoTiny: {
    fontFamily: 'monospace',
    fontSize: 11,
    color: colors.textMuted,
  },
  computedRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  computedValue: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.playerBadgeText,
    fontVariant: ['tabular-nums'],
  },
  labelInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  explainBox: {
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    marginTop: 2,
  },
  explainText: {
    ...type.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  attrCompactCard: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  attrCompactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  attrCompactLabel: {
    ...type.bodyStrong,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  attrCompactStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  attrCompactBtn: {
    width: 38,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabledDim: {
    opacity: 0.35,
  },
  warningText: {
    ...type.caption,
    color: colors.warningText,
    lineHeight: 16,
  },
  attrCompactValue: {
    flex: 1,
    minWidth: 44,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    textAlign: 'center',
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  attrCompactRollBtn: {
    minHeight: 38,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.gmBorder,
    backgroundColor: colors.gmBadgeBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  attrCompactRollText: {
    ...type.caption,
    fontWeight: '700',
    color: colors.gmBadgeText,
  },
  barNumbers: {
    ...type.bodyStrong,
    color: colors.accentPrimary,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.bgElevated,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    backgroundColor: colors.accentSecondary,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 4,
  },
  stepperBtn: {
    width: 48,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    textAlign: 'center',
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  rollChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.gmBorder,
    backgroundColor: colors.gmBadgeBg,
  },
  rollChipText: {
    ...type.caption,
    fontWeight: '700',
    color: colors.gmBadgeText,
  },
  presetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.gmBorder,
    backgroundColor: colors.gmBadgeBg,
  },
  presetLabel: {
    ...type.caption,
    fontWeight: '600',
    color: colors.gmBadgeText,
  },
  stickyRollWrap: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  rollResultCard: {
    backgroundColor: '#231D12',
    borderColor: colors.accentPrimary,
    gap: 4,
  },
  rollHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rollCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rollLabelText: {
    ...type.bodyStrong,
    color: colors.gmBadgeText,
    flex: 1,
  },
  rollTotal: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.accentPrimary,
    fontVariant: ['tabular-nums'],
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 4,
  },
  optionChip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
  },
  optionChipActive: {
    borderColor: colors.accentPrimary,
    backgroundColor: '#292216',
  },
  optionText: {
    ...type.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  optionTextActive: {
    color: colors.accentPrimary,
  },
  listItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  listItemText: {
    ...type.body,
    color: colors.textPrimary,
    flex: 1,
  },
  smallRemoveBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addListRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  addListInput: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...type.body,
  },
  caption: {
    ...type.caption,
    color: colors.textSecondary,
  },
  errorText: {
    ...type.caption,
    color: colors.dangerText,
  },
  successText: {
    ...type.caption,
    color: colors.playerBadgeText,
  },
  maxInput: {
    borderColor: colors.borderStrong,
    color: colors.textSecondary,
  },
  attrGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  attrGridCell: {
    width: '48%',
    flexGrow: 1,
    minWidth: 145,
  },
  conditionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  conditionChip: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    justifyContent: 'center',
  },
  conditionChipActive: {
    borderColor: colors.dangerBg,
    backgroundColor: colors.dangerSurface,
  },
  conditionText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  conditionTextActive: {
    color: colors.dangerText,
  },
  skillTableWrap: {
    gap: spacing.xs,
  },
  skillRow: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  skillTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  skillName: {
    ...type.bodyStrong,
    color: colors.textPrimary,
  },
  skillTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  skillBonus: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.accentPrimary,
    minWidth: 40,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  skillRollBtn: {
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.accentPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  skillRollText: {
    ...type.caption,
    fontWeight: '700',
    color: colors.textOnAccent,
  },
  skillControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  trainingGroup: {
    flexDirection: 'row',
    gap: 4,
    flexWrap: 'wrap',
  },
  trainingChip: {
    minHeight: 36,
    minWidth: 42,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trainingChipActive: {
    borderColor: colors.accentSecondary,
    backgroundColor: colors.playerBadgeBg,
  },
  trainingText: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  trainingTextActive: {
    color: colors.playerBadgeText,
  },
  skillOtherInput: {
    width: 60,
    minHeight: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgSurface,
    color: colors.textPrimary,
    textAlign: 'center',
    fontWeight: '600',
  },
  recordListWrap: {
    gap: spacing.sm,
  },
  recordCard: {
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  recordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recordTitle: {
    ...type.bodyStrong,
    color: colors.accentPrimary,
    flex: 1,
  },
  recordRollRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  recordRollBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
