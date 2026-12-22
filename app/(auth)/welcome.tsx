import { useRouter, type Href } from 'expo-router';
import { Image, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { FormScreen, useWide } from '@/ui/kit';
import { color, space, type, width } from '@/ui/theme';

const seal = require('../../assets/brand/seal.png');
const ground = require('../../assets/brand/card-ground.jpg');

const TITLE = 'Your membership card';
const INTRO = 'Join, pay an exec, and your card is on your phone.';
const safe = (side: 'top' | 'bottom') =>
  Platform.OS === 'web' ? ({ [side === 'top' ? 'paddingTop' : 'paddingBottom']: `calc(24px + env(safe-area-inset-${side}))` } as object) : null;

export default function Welcome() {
  const router = useRouter();
  const wide = useWide();
  const buttons = (
    <>
      <Button label="Join ACAC" onPress={() => router.push('/sign-up' as Href)} />
      <Button variant="secondary" label="Sign in" onPress={() => router.push('/sign-in' as Href)} />
    </>
  );
  // The wide form layout already shows the seal and club name beside the form.
  if (wide) {
    return (
      <FormScreen title={TITLE} intro={INTRO}>
        {buttons}
      </FormScreen>
    );
  }
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={[styles.hero, safe('top')]}>
        <Image source={ground} style={styles.ground} resizeMode="cover" alt="" />
        <Image source={seal} style={styles.seal} alt="" />
        <Text style={styles.club}>Asian Canadians Association Carleton</Text>
      </View>
      <View style={[styles.actions, safe('bottom')]}>
        <View>
          <Text accessibilityRole="header" style={styles.title}>
            {TITLE}
          </Text>
          <Text style={styles.intro}>{INTRO}</Text>
        </View>
        {buttons}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.paper },
  content: { flexGrow: 1 },
  hero: { flexGrow: 1, minHeight: 320, backgroundColor: color.forest, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  ground: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  seal: { width: 168, height: 168 },
  club: { ...type.heading, color: color.onDark, textAlign: 'center', maxWidth: 280 },
  actions: { width: '100%', maxWidth: width.form, alignSelf: 'center', padding: space.lg, paddingTop: space.xl, gap: space.md },
  title: { ...type.title, color: color.ink },
  intro: { ...type.body, color: color.muted, marginBottom: space.sm },
});
