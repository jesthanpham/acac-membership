// React Native loads each component the first time something uses it. With an empty Jest cache that means compiling
// it, and when that happened inside a file's first test it could use up the test's 5 seconds. Load the ones the screens
// use here instead, before any test's clock starts.
if (/\.tsx$/.test(expect.getState().testPath)) {
  const ReactNative = require('react-native');
  for (const name of ['ActivityIndicator', 'Animated', 'FlatList', 'Image', 'Modal', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View']) void ReactNative[name];
}
