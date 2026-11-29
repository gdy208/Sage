import { frenchStrings } from './src/strings/fr';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{frenchStrings.appName}</Text>
      <Text style={styles.message}>{frenchStrings.scaffoldMessage}</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    marginBottom: 8,
    fontSize: 32,
    fontWeight: '700',
  },
  message: {
    fontSize: 16,
    textAlign: 'center',
  },
});
