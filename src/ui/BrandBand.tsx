import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { color, space, type } from './theme';

const sealMark = require('../../assets/brand/seal-mark.png');

/** The forest strip with the seal and the club's name: the top of the card, and of the sign-in screens on a phone. */
export function BrandBand({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.band, style]}>
      <Image source={sealMark} style={styles.seal} alt="" />
      <View style={styles.words}>
        <Text style={styles.club}>ACAC</Text>
        <Text numberOfLines={1} style={styles.full}>
          Asian Canadians Association Carleton
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.snug, paddingHorizontal: space.card, backgroundColor: color.forest },
  seal: { width: 38, height: 38 },
  words: { flex: 1 },
  club: { ...type.club, color: color.onDark },
  full: { ...type.small, color: color.onDark },
});
