import { Alert } from 'react-native';

export interface DirtyGuardActions {
  save: () => Promise<boolean>;
  discard: () => void;
}

export type DirtyChangeCallback = (dirty: boolean, actions?: DirtyGuardActions) => void;

export function confirmDestructive({
  title,
  message,
  confirmLabel = 'Excluir',
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
}): void {
  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: confirmLabel,
      style: 'destructive',
      onPress: () => {
        void onConfirm();
      },
    },
  ]);
}

export function confirmUnsavedChanges({
  title = 'Alterações não salvas',
  message = 'Você tem alterações pendentes. Deseja salvar antes de sair?',
  onSave,
  onDiscard,
}: {
  title?: string;
  message?: string;
  onSave: () => Promise<boolean>;
  onDiscard: () => void;
}): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      {
        text: 'Ficar',
        style: 'cancel',
        onPress: () => resolve(false),
      },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => {
          onDiscard();
          resolve(true);
        },
      },
      {
        text: 'Salvar',
        onPress: async () => {
          const ok = await onSave();
          resolve(ok);
        },
      },
    ]);
  });
}
