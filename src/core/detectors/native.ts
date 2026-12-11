import type { StackDetector } from './types';

/** C and C++. A Makefile alone proves nothing (Go and Python projects have them too): there must be sources. */
export const nativeDetector: StackDetector = {
  id: 'native',
  detect(files) {
    const cmake = files.has('CMakeLists.txt');
    if (!cmake && !files.has('Makefile')) return null;
    const isCpp = files.find(/\.(cpp|cc|cxx|hpp|hh)$/i).length > 0;
    const isC = files.find(/\.c$/i).length > 0;
    if (!cmake && !isCpp && !isC) return null;
    return { id: 'native', label: isC && !isCpp ? 'C' : 'C++', details: cmake ? ['CMake'] : [], category: 'platform' };
  },
};
