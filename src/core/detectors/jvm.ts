import type { StackDetector } from './types';

/** Java and Kotlin, with Gradle or Maven. */
export const jvmDetector: StackDetector = {
  id: 'jvm',
  detect(files) {
    const gradle = ['build.gradle', 'build.gradle.kts'].filter((f) => files.has(f));
    const maven = files.has('pom.xml');
    if (!gradle.length && !maven) return null;

    const build = [...gradle, ...(maven ? ['pom.xml'] : [])].map((f) => files.text(f) ?? '').join('\n');
    const hasKotlin =
      files.find(/\.kt$/).length > 0 || /kotlin\(\s*["']|org\.jetbrains\.kotlin|kotlin-android/i.test(build);
    const hasJava = files.find(/\.java$/).length > 0;
    const [label, ...details] = [...(hasKotlin ? ['Kotlin'] : []), ...(hasJava || !hasKotlin ? ['Java'] : [])];
    if (/spring-boot|org\.springframework\.boot/.test(build)) details.push('Spring Boot');
    if (gradle.length) details.push('Gradle');
    if (maven) details.push('Maven');
    return { id: 'jvm', label, details, category: 'platform' };
  },
};
