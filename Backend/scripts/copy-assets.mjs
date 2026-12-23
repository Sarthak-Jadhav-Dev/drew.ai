import fs from 'node:fs';
import path from 'node:path';

const srcDir = path.resolve('src/modules/renderer/templates');
const destDir = path.resolve('dist/modules/renderer/templates');

if (fs.existsSync(srcDir)) {
  fs.cpSync(srcDir, destDir, { recursive: true, force: true });
  console.log(`Copied renderer templates to ${destDir}`);
}
