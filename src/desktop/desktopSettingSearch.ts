import { MESSAGES, type EffectiveLocale, type I18nKey } from '@/i18n/messages';
import { stageModeLabels } from './stageLayout';

export type SettingCategory = 'appearance' | 'window' | 'playback' | 'eq' | 'lyrics' | 'personalization' | 'ai' | 'storage' | 'about';

export interface SettingTarget {
  category: SettingCategory;
  id: string;
  label: string;
  keywords: string;
}

type SettingKey = Extract<I18nKey, `desktop.settings.${string}`> extends `desktop.settings.${infer Key}` ? Key : never;

interface SettingSearchContext {
  locale: EffectiveLocale;
  mac: boolean;
  shortcuts: ReadonlyArray<{ id: string; label: string; displayKey: string; combo: string }>;
  options: Record<string, string[]>;
}

// Index real row titles in every supported language, plus the choices inside each row.
// The category panes are lazily mounted, so searching never has to render them all.
export function buildSettingIndex({ locale, mac, shortcuts, options }: SettingSearchContext): SettingTarget[] {
  const index: SettingTarget[] = [];
  function add(category: SettingCategory, id: string, names: Record<EffectiveLocale, string>, synonyms = '') {
    index.push({
      category, id, label: names[locale],
      keywords: [...Object.values(names), synonyms, ...(options[id] || [])].join(' '),
    });
  }
  function row(category: SettingCategory, id: SettingKey, synonyms = '') {
    const key: I18nKey = `desktop.settings.${id}`;
    add(category, id, { 'zh-CN': MESSAGES['zh-CN'][key], 'zh-TW': MESSAGES['zh-TW'][key], en: MESSAGES.en[key] }, synonyms);
  }
  row('appearance', 'themeMode', 'dark light system 主题 外观');
  row('appearance', 'accentColor', 'accent 主题色');
  row('appearance', 'appIcon', 'Dock logo 黑黄 白红 黑黃 白紅 黑底黄色 白底红色 黑底黃色 白底紅色 配色');
  row('appearance', 'uiScale', 'zoom 缩放');
  add('appearance', 'density', { 'zh-CN': '歌曲列表密度', 'zh-TW': '歌曲列表密度', en: 'Song list density' }, '行距 行高 紧凑 精簡 舒适 舒適 宽松 compact comfortable');
  row('appearance', 'language');
  row('appearance', 'ambientGlow', 'ambient 氛围光');
  row('appearance', 'immersiveMotion', '动画 动效 motion');
  if (mac) row('appearance', 'immersiveKeepAwake', '常亮 不休眠 sleep');
  add('appearance', 'glass', { 'zh-CN': '液态玻璃材质强度', 'zh-TW': '液態玻璃材質強度', en: 'Liquid Glass' }, '柔和磨砂 折射 frosted soft frost refraction');
  row('appearance', 'searchHotwords');
  add('appearance', 'sidebar', { 'zh-CN': '侧边栏布局与置顶', 'zh-TW': '側邊欄配置與置頂', en: 'Sidebar layout and pins' }, '侧栏 导航 固定 sidebar pinned');
  row('appearance', 'fontFamily', 'typography 排版');
  row('window', 'closeToTray', 'tray minimize 后台');
  if (mac) add('window', 'menubar', { 'zh-CN': 'macOS 顶部菜单栏实时歌词', 'zh-TW': 'macOS 選單列即時歌詞', en: 'Menu bar lyrics' });
  add('window', 'mini', {
    'zh-CN': MESSAGES['zh-CN']['desktop.titlebar.miniMode'],
    'zh-TW': MESSAGES['zh-TW']['desktop.titlebar.miniMode'], en: MESSAGES.en['desktop.titlebar.miniMode'],
  }, 'mini 小窗');
  row('window', 'titlebarFullscreen');
  row('window', 'ipodAlwaysOnTop', 'always on top 悬浮 浮窗');
  row('window', 'globalShortcuts', '键盘 热键 keyboard hotkey keybind');
  for (const sc of shortcuts) {
    index.push({
      id: `shortcut-${sc.id}`, category: 'window',
      label: `${sc.label} · ${sc.displayKey}`,
      keywords: `${sc.combo} ${MESSAGES[locale]['desktop.settings.catShortcuts']}`,
    });
  }
  row('playback', 'qualityTitle', 'flac 320 hi-res 无损');
  add('playback', 'autoKugouVip', {
    'zh-CN': MESSAGES['zh-CN']['vip.autoClaim'], 'zh-TW': MESSAGES['zh-TW']['vip.autoClaim'], en: MESSAGES.en['vip.autoClaim'],
  }, '签到 簽到 check-in');
  add('playback', 'neteaseReporting', { 'zh-CN': '上报播放记录到网易云', 'zh-TW': '回報播放紀錄到網易雲', en: 'Report plays to NetEase' }, 'scrobble 听歌排行');
  add('playback', 'sources', { 'zh-CN': '多音源优先级', 'zh-TW': '多音源優先順序', en: 'Audio source priority' }, '音源排序');
  row('playback', 'doubleClickAction', '双击 插播 double click');
  row('playback', 'transitionMode', '无缝衔接 智能衔接 淡入淡出 gapless fade crossfade');
  row('playback', 'loudnessTitle', 'loudness 音量均衡');
  add('playback', 'lufs', { 'zh-CN': '目标响度基准', 'zh-TW': '目標響度基準', en: 'Target loudness' }, 'LUFS ReplayGain EBU R128');
  row('playback', 'outputGain', '增益 db');
  row('playback', 'spectrum');
  row('playback', 'catEngine', '高级 advanced symphonia cpal wasapi rust');
  row('playback', 'outputDevice', '声卡 音频输出 输出设备 dac output device');
  row('eq', 'openEq', 'equalizer 均衡器 eq');
  row('eq', 'eqPresetLabel', 'bass rock jazz');
  row('eq', 'songEffectsQuick', '伴奏 人声 音效');
  row('lyrics', 'lyricMode', '卡拉OK 逐字 逐行 karaoke');
  row('lyrics', 'lyricSize', '字号 字体');
  row('lyrics', 'showTrans', '翻译 双语 translation');
  add('lyrics', 'romanization', { 'zh-CN': '显示音译 / 罗马音', 'zh-TW': '顯示音譯 / 羅馬音', en: 'Romanization' });
  add('lyrics', 'playlistSort', { 'zh-CN': '歌单默认排序', 'zh-TW': '歌單預設排序', en: 'Default playlist order' }, 'playlist sort');
  row('lyrics', 'floatingLyrics', '桌面歌词 悬浮 锁定 穿透 重置位置 lock');
  row('lyrics', 'lyricsDualLine', '双行 下一句');
  row('lyrics', 'lyricsColor', '歌词颜色');
  add('personalization', 'xiaoyu', { 'zh-CN': '小羽 · 自由桌宠', 'zh-TW': '小羽 · 自由桌寵', en: 'Xiaoyu · Desktop pet' },
    '飞羽报幕 飛羽報幕 切歌 feather announcements 银喉长尾山雀 銀喉長尾山雀 雪团子 雪糰子 桌面宠物 桌宠动作预览 桌寵動作預覽 鼠标穿透 滑鼠穿透 安静模式 安靜模式 桌宠置顶 全屏隐藏 desktop companion long-tailed tit quiet mode click-through pet size');
  row('personalization', 'stageLayout', [
    '自定义舞台 舞台模式 排序 顺序 快速 自訂舞台 順序 stage order quick access customize stages',
    ...Object.values(MESSAGES).flatMap(dict => Object.values(stageModeLabels).map(key => dict[key])),
  ].join(' '));
  add('ai', 'intelligence', { 'zh-CN': '智能服务', 'zh-TW': '智慧服務', en: 'AI services' },
    'OpenCode API Key 大模型 智能 一句话听歌 AI 歌单整理师 曲风 歌词翻译 歌詞翻譯 昨日回响 音乐杂志 lyric translation magazine genre playlist organizer');
  row('storage', 'storageOverviewTitle');
  row('storage', 'audioCache', '清理缓存 打开缓存目录 cache folder clean');
  row('storage', 'cacheLimit', '上限');
  row('storage', 'snapshotCache', '清空快照');
  row('storage', 'backupCenterTitle', '备份 还原 replay');
  row('storage', 'exportFile', '导出备份 json');
  row('storage', 'copyJson', '复制备份');
  row('storage', 'importRestore', '导入备份 还原');
  row('storage', 'backupPasteTitle', '粘贴还原');
  row('about', 'catAbout', '关于Feather 關於Feather 检查更新 檢查更新 复制版本信息 複製版本資訊 问题反馈 問題回報 github releases check for updates copy version info feedback issues');
  return index;
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().trim();
}

export function findSettingTargets(index: SettingTarget[], query: string): SettingTarget[] {
  const q = normalize(query);
  if (!q) return [];
  const words = q.split(/\s+/);
  const matches = [];
  for (const item of index) {
    const title = normalize(item.label);
    const text = title + ' ' + normalize(item.keywords);
    if (!words.every((word) => text.includes(word))) continue;
    const rank = title === q ? 0 : title.startsWith(q) ? 1 : title.includes(q) ? 2 : 3;
    matches.push({ item, rank });
  }
  return matches.sort((a, b) => a.rank - b.rank).map((hit) => hit.item);
}
