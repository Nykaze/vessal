import React, { useEffect, useState } from 'react';
import { StyleProp, StyleSheet, View } from 'react-native';
import { Image, ImageStyle } from 'expo-image';
import { getAssetMeta } from '../../services/media';
import { getSignedAssetUrl } from '../../services/signedUrlCache';
import { colors } from '../../theme/tokens';

/**
 * Componente leve sobre expo-image que resolve URL assinada sob demanda
 * e prefere a miniatura (`thumb_path`) em listas e tokens.
 */
export function AssetImage({
  assetId,
  storagePath,
  thumb = false,
  style,
  fallback,
  accessibilityLabel,
}: {
  assetId?: string | null;
  storagePath?: string | null;
  thumb?: boolean;
  style?: StyleProp<ImageStyle>;
  fallback?: React.ReactNode;
  accessibilityLabel?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const resolve = async () => {
      if (storagePath) {
        const signed = await getSignedAssetUrl(storagePath);
        if (active) setUrl(signed);
        return;
      }
      if (!assetId) {
        if (active) setUrl(null);
        return;
      }
      const meta = await getAssetMeta(assetId);
      if (!meta || !active) return;
      const targetPath = thumb && meta.thumb_path ? meta.thumb_path : meta.storage_path;
      const signed = await getSignedAssetUrl(targetPath);
      if (active) setUrl(signed);
    };

    resolve();
    return () => {
      active = false;
    };
  }, [assetId, storagePath, thumb]);

  if (!url) {
    return (
      <View style={[styles.placeholder, style as object]}>
        {fallback}
      </View>
    );
  }

  return (
    <Image
      source={{ uri: url }}
      style={style}
      contentFit="cover"
      cachePolicy="memory-disk"
      transition={120}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
