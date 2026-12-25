import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Lock, Trash2, X } from 'lucide-react-native';
import { DoorState, SceneWall, WallType } from '../../types/domain';
import { defaultFlagsForWallType } from '../../services/walls';
import { Button } from '../../ui/primitives';
import { colors, iconSize, radius, spacing, touchTarget, type } from '../../theme/tokens';

const WALL_TYPES: { id: WallType; label: string; color: string }[] = [
  { id: 'wall', label: 'Parede', color: '#E5E9F0' },
  { id: 'door', label: 'Porta', color: '#E6BE6A' },
  { id: 'window', label: 'Janela', color: '#5EC4D4' },
  { id: 'secret_door', label: 'Porta Secreta', color: '#B892E6' },
  { id: 'terrain', label: 'Terreno', color: '#D48A4E' },
];

const DOOR_STATES: { id: DoorState; label: string }[] = [
  { id: 'closed', label: 'Fechada' },
  { id: 'open', label: 'Aberta' },
  { id: 'locked', label: 'Trancada' },
  { id: 'secret', label: 'Secreta' },
];

export function WallInspectorModal({
  wall,
  visible,
  onClose,
  onSave,
  onDelete,
}: {
  wall: SceneWall | null;
  visible: boolean;
  onClose: () => void;
  onSave: (patch: {
    wall_type: WallType;
    door_state: DoorState;
    blocks_vision: boolean;
    blocks_light: boolean;
    blocks_movement: boolean;
  }) => void;
  onDelete: () => void;
}) {
  const [wallType, setWallType] = useState<WallType>('wall');
  const [doorState, setDoorState] = useState<DoorState>('closed');
  const [blocksVision, setBlocksVision] = useState(true);
  const [blocksLight, setBlocksLight] = useState(true);
  const [blocksMovement, setBlocksMovement] = useState(true);

  useEffect(() => {
    if (!wall) return;
    setWallType(wall.wall_type);
    setDoorState(wall.door_state);
    setBlocksVision(Boolean(wall.blocks_vision));
    setBlocksLight(Boolean(wall.blocks_light));
    setBlocksMovement(Boolean(wall.blocks_movement));
  }, [wall]);

  if (!wall) return null;

  const isDoor = wallType === 'door' || wallType === 'secret_door';
  const stateOptions = isDoor
    ? DOOR_STATES.filter((s) => (wallType === 'secret_door' ? true : s.id !== 'secret'))
    : [];

  const handleSelectType = (nextType: WallType) => {
    setWallType(nextType);
    const nextState: DoorState =
      nextType === 'secret_door'
        ? doorState === 'open'
          ? 'open'
          : 'secret'
        : nextType === 'door'
          ? doorState === 'secret'
            ? 'closed'
            : doorState
          : 'closed';
    const defaults = defaultFlagsForWallType(nextType, nextState);
    setDoorState(defaults.door_state);
    setBlocksVision(defaults.blocks_vision);
    setBlocksLight(defaults.blocks_light);
    setBlocksMovement(defaults.blocks_movement);
  };

  const handleSelectState = (nextState: DoorState) => {
    setDoorState(nextState);
    const defaults = defaultFlagsForWallType(wallType, nextState);
    setBlocksVision(defaults.blocks_vision);
    setBlocksLight(defaults.blocks_light);
    setBlocksMovement(defaults.blocks_movement);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Editar segmento</Text>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Fechar">
              <X size={iconSize.lg} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.sectionLabel}>Tipo do segmento</Text>
            <View style={styles.chipWrap}>
              {WALL_TYPES.map((item) => {
                const active = wallType === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => handleSelectType(item.id)}
                    style={[styles.chip, active && { borderColor: item.color, backgroundColor: '#252A30' }]}
                  >
                    <View style={[styles.dot, { backgroundColor: item.color }]} />
                    <Text style={[styles.chipText, active && { color: colors.textPrimary }]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {isDoor ? (
              <>
                <Text style={styles.sectionLabel}>Estado da porta</Text>
                <View style={styles.chipWrap}>
                  {stateOptions.map((st) => {
                    const active = doorState === st.id;
                    return (
                      <Pressable
                        key={st.id}
                        onPress={() => handleSelectState(st.id)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        {st.id === 'locked' ? <Lock size={14} color={active ? colors.textOnAccent : colors.textSecondary} /> : null}
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{st.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Text style={styles.sectionLabel}>Bloqueios independentes</Text>
            <View style={styles.switchList}>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Bloqueia visão</Text>
                <Switch
                  value={blocksVision}
                  onValueChange={setBlocksVision}
                  trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                  thumbColor={colors.textPrimary}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Bloqueia luz</Text>
                <Switch
                  value={blocksLight}
                  onValueChange={setBlocksLight}
                  trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                  thumbColor={colors.textPrimary}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Bloqueia movimento</Text>
                <Switch
                  value={blocksMovement}
                  onValueChange={setBlocksMovement}
                  trackColor={{ false: colors.bgBase, true: colors.accentPrimary }}
                  thumbColor={colors.textPrimary}
                />
              </View>
            </View>

            <View style={styles.footer}>
              <Pressable onPress={onDelete} style={styles.deleteBtn} accessibilityLabel="Apagar segmento">
                <Trash2 size={18} color={colors.dangerText} />
                <Text style={styles.deleteText}>Apagar</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <Button
                  label="Salvar segmento"
                  onPress={() =>
                    onSave({
                      wall_type: wallType,
                      door_state: doorState,
                      blocks_vision: blocksVision,
                      blocks_light: blocksLight,
                      blocks_movement: blocksMovement,
                    })
                  }
                />
              </View>
            </View>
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
    maxHeight: '85%',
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chipActive: {
    backgroundColor: colors.accentPrimary,
    borderColor: colors.accentPrimary,
  },
  chipText: {
    ...type.body,
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.textOnAccent,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
  },
  switchList: {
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
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  switchLabel: {
    ...type.body,
    color: colors.textPrimary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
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
  deleteText: {
    ...type.body,
    fontWeight: '600',
    color: colors.dangerText,
  },
});
