import { StyleSheet, Text, View } from 'react-native';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { color, hairline, space, type } from './theme';

/**
 * Fills its parent where a member's photo would be: a plain grey head and shoulders, the same for everyone.
 * - `caption`: why there is no picture, on a white strip along the bottom
 */
export function NoPhoto({ caption }: { caption?: string | null }) {
  return (
    <View style={styles.tile}>
      <Svg aria-hidden width="100%" height="100%" viewBox="0 0 128 164" preserveAspectRatio="xMidYMax slice" fill={color.photoFigure}>
        <Ellipse cx={64} cy={66} rx={25} ry={31} />
        <Path d="M53 88h22v18c5 6 14 8 24 12 13 5 19 17 20 46H9c1-29 7-41 20-46 10-4 19-6 24-12z" />
      </Svg>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { ...StyleSheet.absoluteFill, backgroundColor: color.photo, overflow: 'hidden' },
  caption: {
    ...type.tiny,
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: space.xs,
    borderWidth: hairline,
    borderColor: color.line,
    backgroundColor: color.surface,
    color: color.ink,
    textAlign: 'center',
  },
});
