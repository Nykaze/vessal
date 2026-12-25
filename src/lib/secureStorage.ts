import * as SecureStore from 'expo-secure-store';

/**
 * Adaptador de armazenamento seguro em blocos para o Supabase Auth.
 * O Android Keystore / expo-secure-store limita cada item a ~2048 bytes,
 * enquanto sessões OAuth com JWT + metadados costumam passar de 2KB.
 */
const CHUNK_SIZE = 1800;

function countKey(key: string) {
  return `${key}__chunks`;
}

function chunkKey(key: string, index: number) {
  return `${key}__${index}`;
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      const countRaw = await SecureStore.getItemAsync(countKey(key));
      if (countRaw) {
        const count = Number.parseInt(countRaw, 10);
        if (!Number.isFinite(count) || count <= 0) return null;
        const parts: string[] = [];
        for (let i = 0; i < count; i += 1) {
          const part = await SecureStore.getItemAsync(chunkKey(key, i));
          if (part === null) return null;
          parts.push(part);
        }
        return parts.join('');
      }
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    const prevCountRaw = await SecureStore.getItemAsync(countKey(key));
    const prevCount = prevCountRaw ? Number.parseInt(prevCountRaw, 10) : 0;

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      if (prevCount > 0) {
        await SecureStore.deleteItemAsync(countKey(key));
        for (let i = 0; i < prevCount; i += 1) {
          await SecureStore.deleteItemAsync(chunkKey(key, i));
        }
      }
      return;
    }

    const total = Math.ceil(value.length / CHUNK_SIZE);
    for (let i = 0; i < total; i += 1) {
      const slice = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(chunkKey(key, i), slice);
    }
    await SecureStore.setItemAsync(countKey(key), String(total));
    await SecureStore.deleteItemAsync(key);

    if (prevCount > total) {
      for (let i = total; i < prevCount; i += 1) {
        await SecureStore.deleteItemAsync(chunkKey(key, i));
      }
    }
  },

  async removeItem(key: string): Promise<void> {
    const countRaw = await SecureStore.getItemAsync(countKey(key));
    if (countRaw) {
      const count = Number.parseInt(countRaw, 10);
      if (Number.isFinite(count) && count > 0) {
        for (let i = 0; i < count; i += 1) {
          await SecureStore.deleteItemAsync(chunkKey(key, i));
        }
      }
      await SecureStore.deleteItemAsync(countKey(key));
    }
    await SecureStore.deleteItemAsync(key);
  },
};
