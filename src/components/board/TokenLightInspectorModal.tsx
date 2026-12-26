import React, { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ImagePlus, Minus, Plus, RotateCw, Trash2, X } from 'lucide-react-native';
import { LightData, SceneElement, SceneLayer, TokenData } from '../../types/domain';
import {
  LIGHT_BRIGHT_MAX,
  LIGHT_BRIGHT_MIN,
  LIGHT_DIM_MAX,
  LIGHT_DIM_MIN,
  normalizeLightRadii,
} from '../../engine/boardHelpers';
import { pickAndUploadImage } from '../../services/media';
import { Button, Input } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';

const LIGHT_COLORS = ['#F5B54D', '#FFD88A', '#7CC6FF', '#FF785A', '#7BE0A8', '#C69BFF'];
const SIZE_OPTIONS = [0.5, 1, 2, 3];

function NumStepper({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (n: number) => void;
}) {
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        <Pressable
          onPress={() => onChange(Math.max(min, Math.round((value - step) * 100) / 100))}
          style={styles.stepBtn}
        >
          <Minus size={16} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.stepValue}>{`${value}${suffix}`}</Text>
        <Pressable
          onPress={() => onChange(Math.min(max, Math.round((value + step) * 100) / 100))}
          style={styles.stepBtn}
        >
          <Plus size={16} color={colors.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

export function TokenLightInspectorModal({
  element,
  visible,
  isGm,
  gridSize,
  campaignId,
  currentUserId,
  onClose,
  onSave,
  onDelete,
}: {
  element: SceneElement | null;
  visible: boolean;
  isGm: boolean;
  gridSize: number;
  campaignId: string;
  currentUserId: string;
  onClose: () => void;
  onSave: (patch: {
    layer: SceneLayer;
    asset_id?: string | null;
    width: number;
    height: number;
    rotation: number;
    data_json: Record<string, unknown>;
  }) => void;
  onDelete: () => void;
}) {
  const isLight = element?.type === 'light';

  const [label, setLabel] = useState('');
  const [layer, setLayer] = useState<SceneLayer>('shared');
  const [assetId, setAssetId] = useState<string | null>(null);
  const [sizeCells, setSizeCells] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [showHpBar, setShowHpBar] = useState(false);
  const [hpCurrent, setHpCurrent] = useState(10);
  const [hpMax, setHpMax] = useState(10);
  const [isPlayerVision, setIsPlayerVision] = useState(true);
  const [visionEnabled, setVisionEnabled] = useState(true);
  const [visionRange, setVisionRange] = useState(8);
  const [darkvision, setDarkvision] = useState(0);
  const [lightEnabled, setLightEnabled] = useState(false);
  const [brightCells, setBrightCells] = useState(4);
  const [dimCells, setDimCells] = useState(8);
  const [lightColor, setLightColor] = useState('#F5B54D');
  const [intensity, setIntensity] = useState(0.9);
  const [flicker, setFlicker] = useState(false);
  const [lightWarning, setLightWarning] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!element) return;
    setLayer(element.layer);
    setAssetId(element.asset_id ?? null);
    setRotation(Number(element.rotation) || 0);
    setLightWarning(null);

    if (element.type === 'light') {
      const d = element.data_json as unknown as LightData;
      setLabel(String(d.label ?? 'Luz'));
      setLightEnabled(d.enabled !== false);
      const norm = normalizeLightRadii(Number(d.brightCells ?? 4), Number(d.dimCells ?? 8), 'dim');
      setBrightCells(norm.brightCells);
      setDimCells(norm.dimCells);
      setLightColor(String(d.color ?? '#F5B54D'));
      setIntensity(Number(d.intensity ?? 0.9));
      setFlicker(Boolean(d.flicker));
    } else {
      const d = element.data_json as unknown as TokenData;
      setLabel(String(d.label ?? 'Token'));
      setSizeCells(Number(d.sizeCells ?? Math.max(0.5, Math.round((Number(element.width) / Math.max(16, gridSize)) * 2) / 2)));
      setShowHpBar(Boolean(d.showHpBar));
      setHpCurrent(Number(d.hpCurrent ?? 10));
      setHpMax(Number(d.hpMax ?? 10));
      setIsPlayerVision(d.isPlayerVision !== undefined ? Boolean(d.isPlayerVision) : element.layer === 'shared');
      setVisionEnabled(d.vision?.enabled !== false);
      setVisionRange(Number(d.vision?.rangeCells ?? 8));
      setDarkvision(Number(d.vision?.darkvisionCells ?? 0));
      setLightEnabled(Boolean(d.light?.enabled));
      const norm = normalizeLightRadii(
        Number(d.light?.brightCells ?? 4),
        Number(d.light?.dimCells ?? 8),
        'dim'
      );
      setBrightCells(norm.brightCells);
      setDimCells(norm.dimCells);
      setLightColor(String(d.light?.color ?? '#F5B54D'));
      setIntensity(Number(d.light?.intensity ?? 0.85));
      setFlicker(Boolean(d.light?.flicker));
    }
  }, [element, gridSize]);

  const handleBrightChange = (nextBright: number) => {
    const res = normalizeLightRadii(nextBright, dimCells, 'bright');
    setBrightCells(res.brightCells);
    setDimCells(res.dimCells);
    setLightWarning(res.warning);
  };

  const handleDimChange = (nextDim: number) => {
    const res = normalizeLightRadii(brightCells, nextDim, 'dim');
    setBrightCells(res.brightCells);
    setDimCells(res.dimCells);
    setLightWarning(res.warning);
  };

  if (!element) return null;

  const handleUploadTokenImage = async () => {
    setUploading(true);
    const up = await pickAndUploadImage({
      ownerId: currentUserId,
      campaignId,
      kind: 'token',
      visibility: layer === 'gm' ? 'gm_only' : 'campaign',
    });
    setUploading(false);
    if (up.error) {
      Alert.alert('Erro na imagem', up.error);
      return;
    }
    if (up.asset) setAssetId(up.asset.id);
  };

  const handleSave = () => {
    if (isLight) {
      onSave({
        layer,
        width: 28,
        height: 28,
        rotation: 0,
        data_json: {
          ...element.data_json,
          label: label.trim() || 'Luz',
          enabled: lightEnabled,
          brightCells,
          dimCells: Math.max(brightCells, dimCells),
          color: lightColor,
          intensity,
          flicker,
        },
      });
      return;
    }

    const px = Math.round(sizeCells * gridSize);
    onSave({
      layer,
      asset_id: assetId,
      width: px,
      height: px,
      rotation,
      data_json: {
        ...element.data_json,
        label: label.trim() || 'Token',
        sizeCells,
        showHpBar,
        hpCurrent,
        hpMax: Math.max(1, hpMax),
        isPlayerVision,
        vision: {
          enabled: visionEnabled,
          rangeCells: visionRange,
          darkvisionCells: darkvision,
        },
        light: {
          enabled: lightEnabled,
          brightCells,
          dimCells: Math.max(brightCells, dimCells),
          color: lightColor,
          intensity,
          flicker,
        },
      },
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{isLight ? 'Fonte de luz' : 'Editar token'}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Fechar">
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <Input
              label="Nome"
              value={label}
              onChangeText={setLabel}
              placeholder={isLight ? 'Ex.: Tocha do corredor' : 'Ex.: Guerreiro'}
            />

            {isGm ? (
              <View style={styles.chipWrap}>
                <Pressable
                  onPress={() => setLayer('shared')}
                  style={[styles.chip, layer === 'shared' && styles.chipActive]}
                >
                  <Text style={[styles.chipText, layer === 'shared' && styles.chipTextActive]}>Visível na cena</Text>
                </Pressable>
                <Pressable
                  onPress={() => setLayer('gm')}
                  style={[styles.chip, layer === 'gm' && styles.chipGm]}
                >
                  <Text style={[styles.chipText, layer === 'gm' && { color: colors.gmBadgeText }]}>Oculto (só GM)</Text>
                </Pressable>
              </View>
            ) : null}

            {!isLight ? (
              <>
                <View style={styles.rowBetween}>
                  <Pressable onPress={handleUploadTokenImage} disabled={uploading} style={styles.uploadBtn}>
                    <ImagePlus size={16} color={colors.accentPrimary} />
                    <Text style={styles.uploadText}>
                      {uploading ? 'Enviando...' : assetId ? 'Trocar imagem' : 'Imagem do token'}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => setRotation((r) => (r + 45) % 360)} style={styles.uploadBtn}>
                    <RotateCw size={16} color={colors.textPrimary} />
                    <Text style={styles.uploadText}>{`${rotation}°`}</Text>
                  </Pressable>
                </View>

                <Text style={styles.sectionLabel}>Tamanho em células</Text>
                <View style={styles.chipWrap}>
                  {SIZE_OPTIONS.map((sz) => (
                    <Pressable
                      key={sz}
                      onPress={() => setSizeCells(sz)}
                      style={[styles.chip, sizeCells === sz && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, sizeCells === sz && styles.chipTextActive]}>{`${sz}×${sz}`}</Text>
                    </Pressable>
                  ))}
                </View>

                <View style={styles.card}>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowLabel}>Mostrar barra de vida</Text>
                    <Switch value={showHpBar} onValueChange={setShowHpBar} trackColor={{ false: colors.bgBase, true: colors.accentPrimary }} />
                  </View>
                  {showHpBar ? (
                    <>
                      <NumStepper label="Vida atual" value={hpCurrent} min={0} max={999} onChange={setHpCurrent} />
                      <NumStepper label="Vida máxima" value={hpMax} min={1} max={999} onChange={setHpMax} />
                    </>
                  ) : null}
                </View>

                <Text style={styles.sectionLabel}>Visão do token</Text>
                <View style={styles.card}>
                  <View style={styles.switchRow}>
                    <Text style={styles.rowLabel}>Visão habilitada</Text>
                    <Switch value={visionEnabled} onValueChange={setVisionEnabled} trackColor={{ false: colors.bgBase, true: colors.accentPrimary }} />
                  </View>
                  {isGm ? (
                    <View style={styles.switchRow}>
                      <Text style={styles.rowLabel}>Conta na visão dos jogadores</Text>
                      <Switch value={isPlayerVision} onValueChange={setIsPlayerVision} trackColor={{ false: colors.bgBase, true: colors.accentSecondary }} />
                    </View>
                  ) : null}
                  {visionEnabled ? (
                    <>
                      <NumStepper label="Alcance" value={visionRange} min={1} max={30} suffix=" cél." onChange={setVisionRange} />
                      <NumStepper label="Visão no escuro" value={darkvision} min={0} max={30} suffix=" cél." onChange={setDarkvision} />
                    </>
                  ) : null}
                </View>
              </>
            ) : null}

            <Text style={styles.sectionLabel}>{isLight ? 'Propriedades da luz' : 'Luz própria do token'}</Text>
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <Text style={styles.rowLabel}>Luz ligada</Text>
                <Switch value={lightEnabled} onValueChange={setLightEnabled} trackColor={{ false: colors.bgBase, true: colors.accentPrimary }} />
              </View>
              {lightEnabled ? (
                <>
                  <NumStepper
                    label="Raio brilhante"
                    value={brightCells}
                    min={LIGHT_BRIGHT_MIN}
                    max={LIGHT_BRIGHT_MAX}
                    suffix=" cél."
                    onChange={handleBrightChange}
                  />
                  <NumStepper
                    label="Raio penumbra"
                    value={dimCells}
                    min={LIGHT_DIM_MIN}
                    max={LIGHT_DIM_MAX}
                    suffix=" cél."
                    onChange={handleDimChange}
                  />
                  {lightWarning ? (
                    <Text style={styles.warningText}>{lightWarning}</Text>
                  ) : brightCells >= dimCells ? (
                    <Text style={styles.warningText}>
                      {`Raio brilhante no limite da penumbra (${dimCells} cél.).`}
                    </Text>
                  ) : null}
                  <NumStepper label="Intensidade" value={Math.round(intensity * 100)} min={20} max={100} step={10} suffix="%" onChange={(n) => setIntensity(n / 100)} />
                  <View style={styles.switchRow}>
                    <Text style={styles.rowLabel}>Tremulação de chama</Text>
                    <Switch value={flicker} onValueChange={setFlicker} trackColor={{ false: colors.bgBase, true: colors.accentPrimary }} />
                  </View>
                </>
              ) : null}
            </View>

            {lightEnabled ? (
              <View style={styles.colorRow}>
                {LIGHT_COLORS.map((hex) => (
                  <Pressable
                    key={hex}
                    onPress={() => setLightColor(hex)}
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: hex },
                      lightColor === hex && styles.colorSwatchActive,
                    ]}
                    accessibilityLabel={`Cor ${hex}`}
                  />
                ))}
              </View>
            ) : null}

            <View style={styles.footer}>
              <Pressable onPress={onDelete} style={styles.deleteBtn}>
                <Trash2 size={18} color={colors.dangerText} />
                <Text style={styles.deleteText}>Apagar</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <Button label="Salvar" onPress={handleSave} />
              </View>
            </View>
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
  title: { ...type.heading, color: colors.textPrimary },
  closeBtn: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  sectionLabel: {
    ...type.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  rowBetween: { flexDirection: 'row', gap: spacing.sm },
  uploadBtn: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  uploadText: { ...type.caption, fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.accentPrimary, borderColor: colors.accentPrimary },
  chipGm: { backgroundColor: colors.gmBadgeBg, borderColor: colors.gmBorder },
  chipText: { ...type.caption, fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  chipTextActive: { color: colors.textOnAccent },
  card: {
    backgroundColor: colors.bgBase,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  rowLabel: { ...type.body, fontSize: 14, color: colors.textPrimary },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { minWidth: 64, textAlign: 'center', ...type.body, fontWeight: '700', color: colors.accentPrimary },
  colorRow: { flexDirection: 'row', gap: spacing.sm },
  colorSwatch: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorSwatchActive: { borderColor: colors.textPrimary },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  deleteBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSurface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  deleteText: { ...type.body, fontWeight: '600', color: colors.dangerText },
  warningText: {
    ...type.caption,
    color: colors.warningText,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    lineHeight: 16,
  },
});
