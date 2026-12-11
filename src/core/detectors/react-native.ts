import { jsLibraries } from './js-libraries';
import { allDeps, majorVersion, withVersion, type PackageJson, type StackDetector } from './types';

export const reactNativeDetector: StackDetector = {
  id: 'react-native',
  supersedes: ['node'],
  detect(files) {
    const pkg = files.json<PackageJson>('package.json');
    if (!pkg) return null;
    const deps = allDeps(pkg);
    if (!('expo' in deps) && !('react-native' in deps)) return null;

    const details: string[] = [];
    if ('react-native' in deps) details.push(withVersion('React Native', deps['react-native']));
    if ('expo-router' in deps) details.push('Expo Router');
    else if ('@react-navigation/native' in deps) details.push('React Navigation');
    details.push(...jsLibraries(deps, files));
    if ('typescript' in deps || files.has('tsconfig.json')) details.push('TypeScript');

    if ('expo' in deps) {
      const sdk = majorVersion(deps.expo);
      return { id: 'expo', label: sdk ? `Expo SDK ${sdk}` : 'Expo', details, category: 'platform' };
    }
    return { id: 'react-native', label: details.shift() ?? 'React Native', details, category: 'platform' };
  },
};
