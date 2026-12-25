import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Minus, Plus, Trash2, X } from 'lucide-react-native';
import { GridType, Scene } from '../../types/domain';
import { SceneUpdatePatch } from '../../services/scenes';
import { Button } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';

const GRID_TYPES: { id: GridType; label: string }[] = [
  { id: 'square', label: 'Quadrada' },
  { id: 'hex_pointy', label: 'Hex Pontuda' },
  { id: 'hex_flat', label: 'Hex Plana' },
];

const DARKNESS_PRESETS = [
  { label: 'Dia claro', value: 0 },
  { label: 'Penumbra', value: 0.45 },
  { label: 'Noite', value: 0.78 },
  { label: 'Breu total', value: 1.0 },
];

function Stepper({
  label,
  value,
  display,
  onChange,
  min,
  max,
  step,
}: {
  label: string;
  value: number;
  display?: string;
  onChange: (next: number) => void;
  min: number;
  max: number;
  step: number;
}) {
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        <Pressable
          onPress={() => onChange(Math.max(min, Math.round((value - step) * 100) / 100))}
          style={styles.stepBtn}
          accessibilityLabel={`Diminuir ${label}`}
        >
          <Minus size={16} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.stepValue}>{display ?? String(value)}</Text>
        <Pressable
          onPress={() => onChange(Math.min(max, Math.round((value + step) * 100) / 100))}
          style={styles.stepBtn}
          accessibilityLabel={`Aumentar ${label}`}
        >
          <Plus size={16} color={colors.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

export function SceneSettingsModal({
  scene,
  visible,
  onClose,
  onSave,
  onClearExploredFog,
}: {
  scene: Scene;
  visible: boolean;
  onClose: () => void;
  onSave: (patch: SceneUpdatePatch) => void;
  onClearExploredFog: () => void;
}) {
  const [gridEnabled, setGridEnabled] = useState(scene.grid_enabled);
  const [gridSnap, setGridSnap] = useState(scene.grid_snap);
  const [gridType, setGridType] = useState<GridType>(scene.grid_type ?? 'square');
  const [gridSize, setGridSize] = useState(Number(scene.grid_size) || 64);
  const [gridOffsetX, setGridOffsetX] = useState(Number(scene.grid_offset_x) || 0);
  const [gridOffsetY, setGridOffsetY] = useState(Number(scene.grid_offset_y) || 0);
  const [gridOpacity, setGridOpacity] = useState(Number(scene.grid_opacity) || 0.18);
  const [darkness, setDarkness] = useState(Number(scene.ambient_darkness) || 0);
  const [fogEnabled, setFogEnabled] = useState(scene.fog_enabled !== false);
  const [restrictWalls, setRestrictWalls] = useState(scene.restrict_movement_through_walls !== false);

  useEffect(() => {
    if (!visible) return;
    setGridEnabled(scene.grid_enabled);
    setGridSnap(scene.grid_snap);
    setGridType(scene.grid_type ?? 'square');
    setGridSize(Number(scene.grid_size) || 64);
    setGridOffsetX(Number(scene.grid_offset_x) || 0);
    setGridOffsetY(Number(scene.grid_offset_y) || 0);
    setGridOpacity(Number(scene.grid_opacity) ?? 0.18);
    setDarkness(Number(scene.ambient_darkness) || 0);
    setFogEnabled(scene.fog_enabled !== false);
    setRestrictWalls(scene.restrict_movement_through_walls !== false);
  }, [scene, visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Configurações da cena</Text>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Fechar">
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.sectionLabel}>Grade</Text>
            <View style={styles.chipWrap}>
              {GRID_TYPES.map((g) => {
                const active = gridType === g.id;
                return (
                  <Pressable
                    key={g.id}
                    onPress={() => setGridType(g.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{g.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.card}>
              <View style={styles.switchRow}>
                <Text style={styles.rowLabel}>Mostrar grade</Text>
                <Switch
                  value={gridEnabled}
                  onValueChange={setGridEnabled}
                  trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                  thumbColor={colors.textPrimary}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.rowLabel}>Encaixe na grade</Text>
                <Switch
                  value={gridSnap}
                  onValueChange={setGridSnap}
                  trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                  thumbColor={colors.textPrimary}
                />
              </View>
              <Stepper label="Tamanho (px)" value={gridSize} onChange={setGridSize} min={32} max={160} step={8} />
              <Stepper label="Deslocamento X" value={gridOffsetX} onChange={setGridOffsetX} min={-128} max={128} step={4} />
              <Stepper label="Deslocamento Y" value={gridOffsetY} onChange={setGridOffsetY} min={-128} max={128} step={4} />
              <Stepper
                label="Opacidade"
                value={gridOpacity}
                display={`${Math.round(gridOpacity * 100)}%`}
                onChange={setGridOpacity}
                min={0}
                max={1}
                step={0.1}
              />
            </View>

            <Text style={styles.sectionLabel}>Escuridão ambiente</Text>
            <View style={styles.chipWrap}>
              {DARKNESS_PRESETS.map((p) => {
                const active = Math.abs(darkness - p.value) < 0.04;
                return (
                  <Pressable
                    key={p.label}
                    onPress={() => setDarkness(p.value)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{p.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.card}>
              <Stepper
                label="Nível de escuridão"
                value={darkness}
                display={`${Math.round(darkness * 100)}%`}
                onChange={setDarkness}
                min={0}
                max={1}
                step={0.1}
              />
            </View>

            <Text style={styles.sectionLabel}>Névoa e movimento</Text>
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <Text style={styles.rowLabel}>Névoa de guerra ativa</Text>
                <Switch
                  value={fogEnabled}
                  onValueChange={setFogEnabled}
                  trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                  thumbColor={colors.textPrimary}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.rowLabel}>Paredes bloqueiam movimento</Text>
                <Switch
                  value={restrictWalls}
                  onValueChange={setRestrictWalls}
                  trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                  thumbColor={colors.textPrimary}
                />
              </View>
            </View>

            <Pressable onPress={onClearExploredFog} style={styles.dangerOutlineBtn}>
              <Trash2 size={16} color={colors.dangerText} />
              <Text style={styles.dangerOutlineText}>Limpar memória explorada da cena</Text>
            </Pressable>

            <Button
              label="Salvar configurações"
              onPress={() =>
                onSave({
                  grid_enabled: gridEnabled,
                  grid_snap: gridSnap,
                  grid_type: gridType,
                  grid_size: gridSize,
                  grid_offset_x: gridOffsetX,
                  grid_offset_y: gridOffsetY,
                  grid_opacity: gridOpacity,
                  ambient_darkness: darkness,
                  fog_enabled: fogEnabled,
                  restrict_movement_through_walls: restrictWalls,
                })
              }
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.bgOverlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  title: {
    ...type.heading,
    color: colors.textPrimary,
  },
  closeBtn: {
    width: touchTarget.minHeight,
    height: touchTarget.minHeight,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  sectionLabel: {
    ...type.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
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
  chipActive: {
    backgroundColor: colors.accentPrimary,
    borderColor: colors.accentPrimary,
  },
  chipText: {
    ...type.caption,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.textOnAccent,
  },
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
    minHeight: 50,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  rowLabel: {
    ...type.body,
    fontSize: 14,
    color: colors.textPrimary,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    minWidth: 50,
    textAlign: 'center',
    ...type.body,
    fontWeight: '700',
    color: colors.accentPrimary,
  },
  dangerOutlineBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSurface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  dangerOutlineText: {
    ...type.body,
    fontSize: 14,
    fontWeight: '600',
    color: colors.dangerText,
  },
});
