import React, { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ImagePlus, Package, X } from 'lucide-react-native';
import {
  CampaignItem,
  Character,
  CharacterVisibility,
  SystemField,
  SystemInventoryConfig,
} from '../../types/domain';
import { pickAndUploadImage } from '../../services/media';
import {
  ITEM_QTY_MAX,
  ITEM_QTY_MIN,
  ITEM_WEIGHT_MAX,
  ITEM_WEIGHT_MIN,
  clampNumberWithNotice,
} from '../../engine/bounds';
import { AssetImage } from '../common/AssetImage';
import { Button, Input } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';

const VISIBILITY_OPTIONS: { id: CharacterVisibility; label: string }[] = [
  { id: 'campaign', label: 'Todos' },
  { id: 'owner', label: 'Só dono' },
  { id: 'gm_only', label: 'Só mestre' },
];

export function ItemEditorModal({
  visible,
  item,
  campaignId,
  currentUserId,
  isGm,
  characters,
  inventoryConfig,
  defaultOwnerCharacterId,
  onClose,
  onSave,
}: {
  visible: boolean;
  item: CampaignItem | null;
  campaignId: string;
  currentUserId: string;
  isGm: boolean;
  characters: Character[];
  inventoryConfig?: SystemInventoryConfig;
  defaultOwnerCharacterId?: string | null;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    category: string;
    quantity: number;
    weight: number;
    description: string;
    image_asset_id: string | null;
    visibility: CharacterVisibility;
    owner_character_id: string | null;
    extra_json: Record<string, unknown>;
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [quantityText, setQuantityText] = useState('1');
  const [weightText, setWeightText] = useState('1');
  const [description, setDescription] = useState('');
  const [imageAssetId, setImageAssetId] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<CharacterVisibility>('campaign');
  const [ownerCharacterId, setOwnerCharacterId] = useState<string | null>(null);
  const [extraValues, setExtraValues] = useState<Record<string, unknown>>({});
  const [numWarning, setNumWarning] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const weightLabel = inventoryConfig?.weightLabel ?? 'Peso / Espaços';
  const categoryPresets = inventoryConfig?.categories ?? [];
  const extraFields = inventoryConfig?.extraFields ?? [];

  useEffect(() => {
    if (!visible) return;
    if (item) {
      setName(item.name);
      setCategory(item.category);
      setQuantityText(String(item.quantity));
      setWeightText(String(item.weight));
      setDescription(item.description);
      setImageAssetId(item.image_asset_id);
      setVisibility(item.visibility);
      setOwnerCharacterId(item.owner_character_id);
      setExtraValues(item.extra_json ?? {});
    } else {
      setName('');
      setCategory(categoryPresets[0] ?? '');
      setQuantityText('1');
      setWeightText('1');
      setDescription('');
      setImageAssetId(null);
      setVisibility(defaultOwnerCharacterId ? 'owner' : 'campaign');
      setOwnerCharacterId(defaultOwnerCharacterId ?? null);
      const defaults: Record<string, unknown> = {};
      for (const f of extraFields) {
        if (f.defaultValue !== undefined) defaults[f.id] = f.defaultValue;
      }
      setExtraValues(defaults);
    }
    setNumWarning(null);
  }, [visible, item, defaultOwnerCharacterId]);

  const handleUploadImage = async () => {
    setUploading(true);
    const up = await pickAndUploadImage({
      ownerId: currentUserId,
      campaignId,
      kind: 'item',
      visibility: isGm ? visibility : visibility === 'gm_only' ? 'owner' : visibility,
    });
    setUploading(false);
    if (up.error) {
      Alert.alert('Erro na imagem', up.error);
      return;
    }
    if (up.asset) setImageAssetId(up.asset.id);
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      Alert.alert('Nome obrigatório', 'Informe o nome do item.');
      return;
    }
    const rawQty = Number.parseFloat(quantityText.replace(',', '.'));
    const rawWt = Number.parseFloat(weightText.replace(',', '.'));
    const qtyCheck = clampNumberWithNotice(
      Number.isFinite(rawQty) ? rawQty : NaN,
      ITEM_QTY_MIN,
      ITEM_QTY_MAX,
      'Quantidade'
    );
    const wtCheck = clampNumberWithNotice(
      Number.isFinite(rawWt) ? rawWt : NaN,
      ITEM_WEIGHT_MIN,
      ITEM_WEIGHT_MAX,
      weightLabel
    );
    if (qtyCheck.clamped || wtCheck.clamped) {
      setQuantityText(String(qtyCheck.value));
      setWeightText(String(wtCheck.value));
      setNumWarning([qtyCheck.warning, wtCheck.warning].filter(Boolean).join(' '));
      return;
    }
    setNumWarning(null);
    setSaving(true);
    await onSave({
      name: name.trim(),
      category: category.trim(),
      quantity: qtyCheck.value,
      weight: wtCheck.value,
      description,
      image_asset_id: imageAssetId,
      visibility: isGm ? visibility : visibility === 'gm_only' ? 'owner' : visibility,
      owner_character_id: ownerCharacterId,
      extra_json: extraValues,
    });
    setSaving(false);
  };

  const availableChars = isGm
    ? characters
    : characters.filter((c) => c.owner_id === currentUserId);

  const visOptions = isGm
    ? VISIBILITY_OPTIONS
    : VISIBILITY_OPTIONS.filter((v) => v.id !== 'gm_only');

  const renderExtraField = (field: SystemField) => {
    const val = extraValues[field.id] ?? field.defaultValue ?? '';
    if (field.type === 'select') {
      const selected = String(val);
      return (
        <View key={field.id} style={{ gap: 6 }}>
          <Text style={styles.label}>{field.label}</Text>
          <View style={styles.chipWrap}>
            {(field.options ?? []).map((opt) => {
              const active = selected === opt;
              return (
                <Pressable
                  key={opt}
                  onPress={() => setExtraValues((prev) => ({ ...prev, [field.id]: opt }))}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      );
    }
    return (
      <Input
        key={field.id}
        label={field.label}
        value={String(val)}
        multiline={field.multiline}
        keyboardType={field.type === 'number' ? 'numeric' : 'default'}
        onChangeText={(t) =>
          setExtraValues((prev) => ({
            ...prev,
            [field.id]: field.type === 'number' ? Number.parseFloat(t) || 0 : t,
          }))
        }
      />
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{item ? 'Editar item' : 'Novo item'}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Fechar">
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.imageRow}>
              <AssetImage
                assetId={imageAssetId}
                thumb
                style={styles.previewImg}
                fallback={<Package size={24} color={colors.textMuted} />}
              />
              <Pressable onPress={handleUploadImage} disabled={uploading} style={styles.uploadBtn}>
                <ImagePlus size={16} color={colors.accentPrimary} />
                <Text style={styles.uploadText}>
                  {uploading ? 'Enviando...' : imageAssetId ? 'Trocar imagem' : 'Adicionar imagem'}
                </Text>
              </Pressable>
            </View>

            <Input
              label="Nome do item"
              placeholder="Ex.: Lanterna tática, Corda, Kit médico"
              value={name}
              onChangeText={setName}
            />

            <Input
              label="Categoria"
              placeholder="Categoria livre (ex.: I, Equipamento, Consumível)"
              value={category}
              onChangeText={setCategory}
            />
            {categoryPresets.length > 0 ? (
              <View style={styles.chipWrap}>
                {categoryPresets.map((cat) => {
                  const active = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setCategory(cat)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{`Cat. ${cat}`}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.numRow}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Quantidade"
                  keyboardType="numeric"
                  value={quantityText}
                  onChangeText={(t) => {
                    setQuantityText(t);
                    if (t.trim() === '') return;
                    const parsed = Number.parseFloat(t.replace(',', '.'));
                    if (Number.isFinite(parsed) && (parsed < ITEM_QTY_MIN || parsed > ITEM_QTY_MAX)) {
                      const check = clampNumberWithNotice(parsed, ITEM_QTY_MIN, ITEM_QTY_MAX, 'Quantidade');
                      setQuantityText(String(check.value));
                      setNumWarning(check.warning);
                    } else if (numWarning?.startsWith('Quantidade')) {
                      setNumWarning(null);
                    }
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label={weightLabel}
                  keyboardType="numeric"
                  value={weightText}
                  onChangeText={(t) => {
                    setWeightText(t);
                    if (t.trim() === '') return;
                    const parsed = Number.parseFloat(t.replace(',', '.'));
                    if (Number.isFinite(parsed) && (parsed < ITEM_WEIGHT_MIN || parsed > ITEM_WEIGHT_MAX)) {
                      const check = clampNumberWithNotice(parsed, ITEM_WEIGHT_MIN, ITEM_WEIGHT_MAX, weightLabel);
                      setWeightText(String(check.value));
                      setNumWarning(check.warning);
                    } else if (numWarning?.startsWith(weightLabel)) {
                      setNumWarning(null);
                    }
                  }}
                />
              </View>
            </View>
            {numWarning ? <Text style={styles.warningText}>{numWarning}</Text> : null}

            <Input
              label="Descrição"
              placeholder="Detalhes do item preenchidos pela mesa"
              value={description}
              onChangeText={setDescription}
              multiline
            />

            <Text style={styles.label}>Visibilidade</Text>
            <View style={styles.chipWrap}>
              {visOptions.map((opt) => {
                const active = visibility === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setVisibility(opt.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Dono (ficha opcional)</Text>
            <View style={styles.chipWrap}>
              <Pressable
                onPress={() => setOwnerCharacterId(null)}
                style={[styles.chip, ownerCharacterId === null && styles.chipActive]}
              >
                <Text style={[styles.chipText, ownerCharacterId === null && styles.chipTextActive]}>
                  Sem dono
                </Text>
              </Pressable>
              {availableChars.map((c) => {
                const active = ownerCharacterId === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setOwnerCharacterId(c.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
                  </Pressable>
                );
              })}
            </View>

            {extraFields.length > 0 ? (
              <View style={{ gap: spacing.sm }}>
                <Text style={styles.label}>Campos extras do sistema</Text>
                {extraFields.map(renderExtraField)}
              </View>
            ) : null}

            <Button label={item ? 'Salvar item' : 'Criar item'} loading={saving} onPress={handleSubmit} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.bgOverlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  title: { ...type.title, color: colors.textPrimary },
  closeBtn: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  previewImg: {
    width: 60,
    height: 60,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadBtn: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  uploadText: { ...type.bodyStrong, fontSize: 14, color: colors.textPrimary },
  warningText: { ...type.caption, color: colors.warningText, lineHeight: 16 },
  numRow: { flexDirection: 'row', gap: spacing.sm },
  label: { ...type.caption, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { borderColor: colors.accentPrimary, backgroundColor: '#292216' },
  chipText: { ...type.caption, fontWeight: '600', color: colors.textSecondary },
  chipTextActive: { color: colors.accentPrimary },
});
