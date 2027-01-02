import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const variant = process.argv[2];
if (!['debug', 'release'].includes(variant)) throw new Error('需要指定 debug 或 release。');
const output = join(root, 'android/app/build/outputs/apk');
const dir = join(output, variant);
const source = join(dir, `app-${variant}.apk`);
const appId = 'com.xhd2005.puretone';
if (realpathSync(source) !== source || !lstatSync(source).isFile()) throw new Error('APK 来源不明确。');
const metadata = JSON.parse(readFileSync(join(dir, 'output-metadata.json'), 'utf8'));
const [apk] = metadata.elements;
if (metadata.applicationId !== appId || metadata.variantName !== variant || metadata.elements.length !== 1 ||
    join(dir, apk.outputFile) !== source || !/^\d[\w.+-]*$/.test(apk.versionName)) {
  throw new Error('无法唯一确认 Feather APK 及版本，保留旧包。');
}

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  readFileSync(join(root, 'android/local.properties'), 'utf8').match(/^sdk\.dir=(.+)$/m)?.[1];
const builds = join(sdk, 'build-tools');
const tools = readdirSync(builds).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
  .map(name => join(builds, name)).find(path => ['aapt', 'apksigner'].every(tool => existsSync(join(path, tool))));
if (!tools) throw new Error('未找到 Android SDK 校验工具。');
function identify(file) {
  const manifest = execFileSync(join(tools, 'aapt'), ['dump', 'badging', file], { encoding: 'utf8' });
  return manifest.match(/^package: name='([^']+)' .*?versionName='([^']+)'/m);
}
const identity = identify(source);
if (identity?.[1] !== appId || identity[2] !== apk.versionName) throw new Error('APK 应用 ID 或版本不符。');
execFileSync(join(tools, 'apksigner'), ['verify', source]);

const destination = join(root, `Feather-${apk.versionName}.apk`);
const old = [];
function collect(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (folder !== root && entry.isDirectory()) collect(path);
    if (!entry.isFile() || path === source) continue;
    const named = /^Feather(?:[-_ ](?:Android[-_ ])?v?\d.*|[ _-](?:backup|verify|old|copy|副本|备份|验证).*| \(\d+\))?\.apk$/i.test(entry.name);
    if (!named && !(folder !== root && /^app-(debug|release)(-unsigned)?\.apk$/.test(entry.name))) continue;
    if (identify(path)?.[1] === appId) old.push(path);
  }
}
collect(root);
collect(output);
if (lstatSync(destination, { throwIfNoEntry: false }) && !old.includes(destination)) {
  throw new Error('安装包目标路径被其他文件占用，停止替换。');
}
renameSync(source, destination);
for (const path of old) if (path !== destination) unlinkSync(path);
console.log('已保留', destination, variant);
