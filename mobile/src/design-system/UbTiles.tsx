import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, toneBg, toneInk, useColours, type Tone } from '../theme';

import { UbText } from './UbText';

/**
 * The canvas's summary tiles: two or three side by side under the title,
 * each tinted in its tone, with a 12 pt label, the figure (21 pt for two
 * tiles, 17 pt for three) and an optional 12 pt line under it.
 */
export interface UbTile {
  readonly label: string;
  readonly value: string;
  readonly tone: Tone;
  readonly sub?: string;
}

function UbTilesBase({ tiles, testID }: Readonly<{ tiles: readonly UbTile[]; testID?: string }>) {
  const colours = useColours();
  const many = tiles.length > 2;
  return (
    <View testID={testID} style={styles.row}>
      {tiles.map((tile) => (
        <View key={tile.label} style={[styles.tile, { backgroundColor: toneBg(colours, tile.tone) }]}>
          <UbText variant="tileLabel" style={{ color: toneInk(colours, tile.tone) }} numberOfLines={1}>
            {tile.label}
          </UbText>
          <UbText variant={many ? 'tileFigureSm' : 'tileFigure'} tabular numberOfLines={1} adjustsFontSizeToFit style={{ color: toneInk(colours, tile.tone) }}>
            {tile.value}
          </UbText>
          {tile.sub ? (
            <UbText variant="small" tone="muted" numberOfLines={1}>
              {tile.sub}
            </UbText>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, gap: 2, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.tile },
});

export const UbTiles = memo(UbTilesBase);
