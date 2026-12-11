import { describe, expect, it } from 'vitest';
import { storePackageFamily } from '../src/core/paths';

describe('storePackageFamily', () => {
  it('reads the family from a Store install folder', () => {
    const exe = String.raw`C:\Program Files\WindowsApps\Hummmus.Projectory_1.0.0.0_x64__abcde12345fgh\app\Projectory.exe`;
    expect(storePackageFamily(exe)).toBe('Hummmus.Projectory_abcde12345fgh');
  });

  it('is null for a regular install and a dev run', () => {
    expect(storePackageFamily(String.raw`C:\Users\a\AppData\Local\Programs\Projectory\Projectory.exe`)).toBeNull();
    expect(storePackageFamily(String.raw`C:\dev\projectory\node_modules\electron\dist\electron.exe`)).toBeNull();
    expect(storePackageFamily('/Applications/Projectory.app/Contents/MacOS/Projectory')).toBeNull();
  });
});
