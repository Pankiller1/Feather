// Called after build-dmg.sh has identified exactly one fresh Tauri image.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'src-tauri/target');
const output = join(target, 'release/bundle/dmg');
const source = resolve(process.argv[2]);
const { version } = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
if (!/^\d[\w.+-]*$/.test(version) || !source.startsWith(join(output, 'Feather_' + version + '_'))) {
  throw new Error('Feather DMG 版本不匹配，保留旧包。');
}
const destination = join(root, `Feather-${version}.dmg`);

if (dirname(source) !== output || realpathSync(source) !== source || !lstatSync(source).isFile() ||
    !/\/Feather_[0-9][^/]*\.dmg$/.test(source)) {
  throw new Error('无法确认 Feather DMG 来源，保留旧包。');
}
if (lstatSync(destination, { throwIfNoEntry: false })?.isFile() === false) {
  throw new Error('目标 DMG 不是普通文件，停止替换。');
}
execFileSync('hdiutil', ['verify', source], { stdio: 'inherit' });

// Only inspect the project root and Tauri build tree. Never follow symlinks.
const old = new Set();
const featherImage = /^Feather(?:[_-]v?\d.*|[ _-](?:backup|verify|old|copy|副本|备份|验证)(?:[ _.-].*)?| \(\d+\))?\.dmg$/i;
function collect(dir, recursive) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (recursive && entry.isDirectory()) collect(path, true);
    if (entry.isFile() && path !== source && featherImage.test(entry.name)) old.add(path);
  }
}
collect(root, false);
collect(target, true);

// Finder may otherwise keep showing the previous build under the same name.
if (old.size) {
  const plist = execFileSync('hdiutil', ['info', '-plist']);
  const { images } = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', '--', '-'], { input: plist }));
  for (const image of images) {
    if (!old.has(image['image-path'])) continue;
    const volume = image['system-entities'].find(item => item['mount-point']);
    if (volume) execFileSync('hdiutil', ['detach', volume['mount-point']], { stdio: 'inherit' });
  }
}

// Atomic replacement leaves the previous root image intact if the move fails.
const replaced = lstatSync(destination, { throwIfNoEntry: false }) && realpathSync(destination);
renameSync(source, destination);
for (const path of old) {
  if (path !== destination && path !== replaced) unlinkSync(path);
}
console.log('已保留', destination);
