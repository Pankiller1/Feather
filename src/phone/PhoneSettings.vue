<script setup lang="ts">
import { computed, ref } from 'vue';
import { Icon } from '@iconify/vue';
import back from '@iconify/icons-tabler/chevron-left';
import down from '@iconify/icons-tabler/chevron-down';
import { useSettingsStore, type AppIcon, type TransitionModeId } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import type { SleepTimerMode } from '@/types/music';
import right from '@iconify/icons-tabler/chevron-right';
import audio from '@iconify/icons-tabler/adjustments-horizontal';
import paint from '@iconify/icons-tabler/paint';
import lyrics from '@iconify/icons-tabler/align-left';
import db from '@iconify/icons-tabler/database';
import info from '@iconify/icons-tabler/info-circle';
import devices from '@iconify/icons-tabler/devices';
import scan from '@iconify/icons-tabler/qrcode';
import { usePhoneReplay } from '@/stores/phoneReplay';
import { useAccountsStore } from '@/stores/accounts';
import { dailyVipState } from '@/services/kugou/dailyVip';
import PureToneMark from '@/components/PureToneMark.vue';
import { echoPlayer } from '@/native/echoPlayer';
import { echoSystem } from '@/native/echoSystem';
import blackYellow from '../../design/feather-air/line/Feather.svg';
import whiteRed from '../../design/feather-air/line/Feather-white-red.svg';
import { useUiStore } from '@/stores/ui';

const props = defineProps<{ version: string }>();
const motion = defineModel<boolean>('motion', { required:true });
const emit = defineEmits<{ close: [] }>();
const ui = useUiStore();
const settings = useSettingsStore();
const player = usePlayerStore();
const icons = [
  { id: 'black-yellow', label: '黑黄', image: blackYellow },
  { id: 'white-red', label: '红白', image: whiteRed },
] as const;
const switchingIcon = ref(false);
async function setIcon(id: AppIcon) {
  if (switchingIcon.value || settings.appIcon === id) return;
  switchingIcon.value = true;
  try {
    await echoSystem.setLauncherIcon(id === 'white-red');
    settings.appIcon = id;
    echoSystem.haptic('selection');
  } catch {
    ui.showToast('图标切换失败，请重试');
  } finally {
    switchingIcon.value = false;
  }
}
const transitions: [TransitionModeId, string][] = [
  ['off', '关闭'], ['gapless', '无缝'], ['fade', '淡入淡出'], ['natural', '自然'], ['rhythm', '智能'],
];
const timers: [SleepTimerMode, string][] = [
  ['off', '关闭'], ['track', '本曲后'], ['15', '15 分钟'], ['30', '30 分钟'], ['60', '60 分钟'],
];
const durations = computed(() => ['fade', 'natural', 'rhythm'].includes(settings.transitionMode));
const mixing = computed(() => ['loading', 'active'].includes(player.karaoke.status));
const offsetKey = computed(() => player.currentSong?.hash?.toLowerCase() || player.currentSong?.id || '');
const offset = computed(() => settings.getLyricOffset(offsetKey.value));
const seconds = (ms: number) => (ms / 1000).toFixed(1) + ' 秒';

// A configuration change rebuilds the native queue. Commit each drag only once.
const transitionMs = ref(settings.transitionDurationMs || 4500);
const fadeMs = ref(settings.playbackFadeInMs);
function setMode(mode: TransitionModeId) {
  if (!settings.transitionDurationMs && mode !== 'off' && mode !== 'gapless') settings.transitionDurationMs = 4500;
  settings.transitionMode = mode;
}

const used = ref('读取中…');
const accounts = useAccountsStore();
const replay = usePhoneReplay();
const pairingCode = ref('');
const forgetPeer = ref('');
const vip = computed(() => {
  if (!settings.autoKugouVip) return '已关闭';
  if (!accounts.isLoggedIn) return '登录酷狗后自动领取';
  const state = dailyVipState(accounts.activeAccount?.userid || '');
  return { checking:'正在领取…', done:'今日已领取', waiting:'等待自动领取',
    later:'暂未领取，稍后自动重试', verify:'酷狗需要安全验证，已暂停领取' }[state];
});
async function pair(scanCode: boolean) {
  let code = pairingCode.value;
  if (scanCode) {
    const result = await echoSystem.scanQrCode();
    if (!result.scanned) {
      if (result.error) ui.showToast(result.error);
      return;
    }
    code = result.text;
  }
  if (await replay.pair(code)) pairingCode.value = '';
}
function forget(peer: string) {
  if (forgetPeer.value !== peer) { forgetPeer.value = peer; return; }
  forgetPeer.value = '';
  void replay.forget(peer);
}
const menu = computed(() => [
  { key:'audio', title:'播放与音质', hint: '歌曲衔接 · ' + transitions.find(([id]) => id === settings.transitionMode)?.[1] + ' · ' + player.playbackSpeed + '×', icon:audio, color:'#7165da' },
  { key:'theme', title:'外观与动效', hint: { system:'跟随系统', light:'浅色', dark:'深色' }[settings.appearance] + ' · ' + (motion.value ? '开启动效' : '减少动效'), icon:paint, color:'#e58248' },
  { key:'lyrics', title:'歌词与显示', hint: (settings.lyricRenderMode === 'karaoke' ? '逐字' : '逐行') + '高亮 · ' + (settings.showTranslation ? '显示翻译' : '隐藏翻译'), icon:lyrics, color:'#299d87' },
  { key:'sync', title:'账号与同步', hint:'每日 VIP · Replay 听歌档案', icon:devices, color:'#319781' },
  { key:'cache', title:'存储与缓存', hint: '音频缓存 · ' + used.value, icon:db, color:'#4687d4' },
  { key:'about', title:'关于 Feather', hint: 'Android · ' + props.version, icon:info, color:'#83869c' },
] as const);
const sub = ref<typeof menu.value[number]['key']>();
const clearing = ref(false);
const confirm = ref(false);
function goBack() {
  if (forgetPeer.value) forgetPeer.value = '';
  else if (confirm.value) confirm.value = false;
  else if (sub.value) sub.value = undefined;
  else return false;
  return true;
}
defineExpose({ back:goBack });
async function readCache() {
  const { usedBytes } = await echoPlayer.getAudioCacheStats();
  used.value = usedBytes < 1024 ** 3 ? (usedBytes / 1024 ** 2).toFixed(1) + ' MB' : (usedBytes / 1024 ** 3).toFixed(2) + ' GB';
}
void readCache();
async function clearCache() {
  if (clearing.value) return;
  confirm.value = false;
  clearing.value = true;
  try {
    const ok = await echoPlayer.clearAudioCache();
    await readCache();
    ui.showToast(ok ? '已清理音频缓存' : '清理失败，请稍后重试');
  } finally { clearing.value = false; }
}
</script>

<template>
  <section class="preferences" role="dialog" aria-label="设置" aria-modal="true">
    <header>
      <button aria-label="返回" @click="goBack() || emit('close')"><Icon :icon="back" /></button>
      <h1 v-if="sub">{{ menu.find(m => m.key === sub)?.title }}</h1>
    </header>
    <div :key="sub" class="scroll">
      <div class="content">
        <template v-if="!sub">
          <h3>设置</h3>
          <section v-for="(group,i) in [menu.slice(0,3),menu.slice(3)]" :key="i" class="group">
            <button v-for="item in group" :key="item.key" :data-setting="item.key" @click="sub = item.key">
              <span class="symbol" :style="{ background:item.color }"><Icon :icon="item.icon" /></span>
              <span><b>{{ item.title }}</b><small>{{ item.hint }}</small></span>
              <Icon :icon="right" />
            </button>
          </section>
        </template>
        <template v-else-if="sub === 'sync'">
          <h2>酷狗音乐</h2>
          <section>
            <label>每日自动领取 VIP<input type="checkbox" v-model="settings.autoKugouVip" /></label>
          </section>
          <p role="status">{{ vip }}。领取资格以酷狗返回结果为准。</p>
          <h2>Replay 听歌档案</h2>
          <section class="sync">
            <template v-if="accounts.isLoggedIn">
              <div v-for="pc in replay.computers" :key="pc.peer" class="computer">
                <span>{{ pc.name }} · {{ pc.peer.slice(-4).toUpperCase() }}
                  <small v-if="replay.waiting.includes(pc.peer)">等待电脑上线，稍后自动重试</small>
                  <small v-else>{{ pc.lastSync ? '上次同步 ' + new Date(pc.lastSync).toLocaleString('zh-CN') : '等待首次同步' }}</small>
                </span>
                <button :disabled="replay.busy" @click="forget(pc.peer)">{{ forgetPeer === pc.peer ? '确认解除' : '解除配对' }}</button>
              </div>
              <button v-if="replay.computers.length" :disabled="replay.busy" @click="replay.sync(true)">
                {{ replay.busy ? '正在连接…' : '立即同步' }}
              </button>
              <button :disabled="!replay.ready || replay.busy" @click="pair(true)"><Icon :icon="scan" />扫码配对电脑</button>
              <form @submit.prevent="pair(false)">
                <input v-model="pairingCode" type="text" maxlength="80" autocomplete="off" autocapitalize="characters"
                  :spellcheck="false" aria-label="手机配对码" placeholder="或粘贴电脑上的配对码" />
                <button :disabled="!replay.ready || replay.busy || !pairingCode.trim()">配对</button>
              </form>
            </template>
            <button v-else @click="ui.loginModalOpen = true">登录酷狗音乐</button>
          </section>
          <p v-if="replay.error" role="alert">{{ replay.error }}</p>
          <p>在电脑的 Replay → 局域网同步中选择「配对手机」。两端需要登录同一酷狗账号，并连接同一局域网。</p>
          <p>配对后自动将本机听歌记录和曲目详情发送至电脑。解除配对会停止发送，已归档的记录会保留。</p>
        </template>
        <template v-else-if="sub === 'audio'">
          <h2>歌曲衔接</h2>
          <section>
            <div class="modes">
              <button v-for="[id,title] in transitions" :key="id" :aria-pressed="settings.transitionMode === id"
                @click="setMode(id)">{{ title }}</button>
            </div>
            <label v-if="durations" class="slider">
              <span>{{ settings.transitionMode === 'fade' ? '淡入淡出时长' : '过渡时长' }}</span>
              <output>{{ seconds(transitionMs) }}</output>
              <input type="range" min="1500" max="10000" step="500" v-model.number="transitionMs"
                @change="settings.transitionDurationMs = transitionMs" @pointercancel="transitionMs = settings.transitionDurationMs" />
            </label>
            <label v-if="settings.transitionMode === 'rhythm'">节拍同步<input type="checkbox" v-model="settings.transitionBeatSync" /></label>
            <label>播放时淡入<input type="checkbox" v-model="settings.playbackFadeInEnabled" /></label>
            <label v-if="settings.playbackFadeInEnabled" class="slider">
              <span>淡入时长</span><output>{{ seconds(fadeMs) }}</output>
              <input type="range" min="500" max="3000" step="100" v-model.number="fadeMs"
                @change="settings.playbackFadeInMs = fadeMs" @pointercancel="fadeMs = settings.playbackFadeInMs" />
            </label>
          </section>
          <p v-if="mixing">K 歌期间暂停歌曲间的交叉淡入淡出。</p>
          <h2>音频与播放</h2>
          <section>
            <label>优先音质
              <select v-model="settings.quality" :disabled="mixing">
                <option value="128">标准 128k</option><option value="320">高品 320k</option>
                <option value="flac">无损 FLAC</option><option value="high">母带 Hi-Res</option>
              </select><Icon :icon="down" />
            </label>
            <label>音量均衡<input type="checkbox" v-model="settings.volumeLeveling" /></label>
            <label v-if="settings.volumeLeveling" class="slider">
              <span>目标响度</span><output>{{ settings.volumeTargetLufs }} LUFS</output>
              <input v-model.number="settings.volumeTargetLufs" type="range" min="-24" max="-8" step="1" />
            </label>
            <label>播放速度
              <select :value="player.playbackSpeed" @change="player.setPlaybackSpeed(Number(($event.target as HTMLSelectElement).value))">
                <option v-for="speed in [0.5, 0.75, 1, 1.25, 1.5, 2]" :key="speed" :value="speed">{{ speed }}×</option>
              </select><Icon :icon="down" />
            </label>
            <label>定时停止
              <select :value="player.sleepTimerMode" @change="player.setSleepTimer(($event.target as HTMLSelectElement).value as SleepTimerMode)">
                <option v-for="[id, title] in timers" :key="id" :value="id">{{ title }}</option>
              </select><Icon :icon="down" />
            </label>
          </section>
        </template>
        <template v-else-if="sub === 'theme'">
          <h2>外观</h2>
          <section>
            <label>界面模式
              <select v-model="settings.appearance">
                <option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option>
              </select><Icon :icon="down" />
            </label>
            <label>主题色
              <select v-model="settings.accentMode">
                <option value="dynamic">跟随封面</option><option value="apple-music-red">音符红</option><option value="moonlit-indigo">月光靛蓝</option>
              </select><Icon :icon="down" />
            </label>
            <label>界面动效<input v-model="motion" type="checkbox" /></label>
          </section>
          <h2>应用图标</h2>
          <section class="icons" aria-label="应用图标">
            <button v-for="icon in icons" :key="icon.id" :aria-pressed="settings.appIcon === icon.id"
              :disabled="switchingIcon" @click="setIcon(icon.id)">
              <img :src="icon.image" alt="" width="58" height="58" />
              {{ icon.label }}
            </button>
          </section>
        </template>
        <template v-else-if="sub === 'lyrics'">
          <h2>歌词与显示</h2>
          <section>
            <label>歌词大小
              <select v-model="settings.lyricFontSize"><option value="standard">标准</option><option value="large">大</option><option value="xlarge">特大</option></select>
              <Icon :icon="down" />
            </label>
            <label>高亮方式
              <select v-model="settings.lyricRenderMode"><option value="karaoke">逐字</option><option value="line">逐行</option></select>
              <Icon :icon="down" />
            </label>
            <label>显示音译 / 罗马音<input type="checkbox" v-model="settings.showRomanization" /></label>
            <label>显示翻译<input type="checkbox" v-model="settings.showTranslation" /></label>
            <label>播放时保持亮屏
              <select v-model="settings.keepScreenOnMode"><option value="off">关闭</option><option value="lyrics">歌词页</option><option value="both">整个播放页</option></select>
              <Icon :icon="down" />
            </label>
            <div v-if="offsetKey" class="offset">本曲歌词时间
              <button aria-label="歌词提前 0.1 秒" @click="settings.adjustLyricOffset(offsetKey, 100)">−</button>
              <button aria-label="重置歌词时间" @click="settings.resetLyricOffset(offsetKey)">{{ seconds(-offset) }}</button>
              <button aria-label="歌词延后 0.1 秒" @click="settings.adjustLyricOffset(offsetKey, -100)">＋</button>
            </div>
          </section>
        </template>
        <template v-else-if="sub === 'cache'">
          <h2>音频缓存</h2>
          <section>
            <label>已占用 <output>{{ used }}</output></label>
            <label>缓存上限
              <select v-model.number="settings.audioCacheMaxMb">
                <option :value="500">500 MB</option><option :value="1024">1 GB</option><option :value="2048">2 GB</option>
                <option :value="4096">4 GB</option><option :value="0">不限</option>
              </select><Icon :icon="down" />
            </label>
          </section>
          <button v-if="!confirm" class="clear" :disabled="clearing" @click="confirm = true">{{ clearing ? '正在清理…' : '清理音频缓存' }}</button>
          <div v-else class="confirm">
            <p>清理后再次播放需要重新加载，歌单和设置会保留。</p>
            <button @click="confirm = false">取消</button><button @click="clearCache">确认清理</button>
          </div>
        </template>
        <div v-else class="about">
          <PureToneMark :size="86" /><h3>Feather</h3><p>Android · {{ version }}</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sync button { display:flex; align-items:center; justify-content:center; gap:8px; min-height:48px; color:var(--ink); font-size:15px; font-weight:550; }
.sync > button { width:100%; }
.sync > * + * { border-top:1px solid var(--hairline); }
.sync button:disabled { opacity:.48; }
.sync form,.computer { display:flex; align-items:center; gap:10px; }
.sync input,.computer span { min-width:0; flex:1; font-size:15px; }
.sync input { height:50px; outline:none; background:transparent; }
.computer { padding-block:8px; }
.computer small { display:block; margin-top:4px; font-size:12px; color:var(--text-secondary); }
.computer button,[role=alert] { color:var(--tone-danger-fg); font-size:13px; }
.content section.icons { display:flex; padding:10px; gap:10px; }
.icons button { flex:1; display:grid; justify-items:center; gap:9px; padding:14px; border-radius:15px; font-size:14px; transition:background-color .2s; }
.icons button[aria-pressed=true] { background:rgba(var(--accent-rgb),.12); box-shadow:inset 0 0 0 2px var(--accent); font-weight:650; }
.icons img { border-radius:14px; box-shadow:0 3px 9px #15142717,inset 0 0 0 1px var(--hairline); }
.preferences { position:absolute; inset:0; z-index:6; background:var(--bg-grouped); color:var(--text-primary); display:flex; flex-direction:column; }
header { position:relative; flex:none; padding:calc(12px + var(--safe-top)) 14px 12px; display:flex; align-items:center; }
header button { width:44px; height:44px; display:grid; place-items:center; font-size:24px; z-index:1; }
h1 { position:absolute; width:100%; left:0; text-align:center; font-size:18px; font-weight:650; }
.scroll { flex:1; overflow-y:auto; overscroll-behavior:contain; margin-bottom:var(--safe-bottom); }
.content { padding:0 18px 32px; margin:auto; max-width:620px; }
h2 { font-size:15px; font-weight:600; margin:22px 4px 9px; color:var(--text-secondary); }
h2:first-child { margin-top:6px; }
.content > section { border-radius:21px; padding:0 16px; background:var(--bg-card); }
label,.offset { display:flex; align-items:center; min-height:56px; font-size:15px; font-weight:500; }
label + label,.offset { border-top:1px solid var(--hairline); }
select { appearance:none; text-align:right; margin-left:auto; background:transparent; font-weight:450; color:var(--text-secondary); height:48px; }
select + svg { margin-left:5px; color:var(--text-secondary); pointer-events:none; }
input[type=checkbox] { position:relative; appearance:none; width:44px; height:26px; border-radius:18px; background:#85859160; margin-left:auto; transition:background .2s; }
input[type=checkbox]:checked { background:var(--accent); }
input[type=checkbox]::after { content:''; position:absolute; top:3px; left:3px; width:20px; height:20px; background:white; border-radius:50%; box-shadow:0 1px 4px #0003; transition:transform .2s; }
input[type=checkbox]:checked::after { transform:translateX(18px); }
.slider { flex-wrap:wrap; padding-top:13px; }
output { margin-left:auto; color:var(--text-secondary); font-size:14px; font-variant-numeric:tabular-nums; }
input[type=range] { width:100%; height:42px; margin:0; accent-color:var(--accent); }
.modes { display:flex; padding:14px 0 4px; gap:3px; }
.modes button { flex:1; height:41px; font-size:14px; border-radius:12px; white-space:nowrap; }
.modes button:nth-child(3) { flex:1.6; }
.modes button[aria-pressed=true] { background:var(--accent); color:var(--accent-fg); }
.offset button { min-width:40px; height:44px; color:var(--accent); }
.offset button:first-child { margin-left:auto; }
.offset button:nth-child(2) { width:65px; font-size:14px; font-variant-numeric:tabular-nums; }
p { font-size:13px; color:var(--text-secondary); padding:8px 2px 0; }

.content { animation:arrive .28s ease-out; }
@keyframes arrive { from { opacity:0; transform:translateX(16px); } }
h3 { font-size:30px; font-weight:720; margin:6px 6px 21px; letter-spacing:-1px; }
.group { margin-bottom:18px; }
.group button { width:100%; display:flex; align-items:center; text-align:left; min-height:80px; gap:14px; }
.group button + button { border-top:1px solid var(--hairline); }
.symbol { width:39px; height:39px; border-radius:13px; display:grid; place-items:center; font-size:22px; color:white; }
.group b { font-weight:590; font-size:16px; }
.group small { display:block; font-size:13px; color:var(--text-secondary); margin-top:4px; }
.group button > svg { margin-left:auto; font-size:18px; color:var(--text-tertiary); }
.clear,.confirm { border-radius:18px; margin-top:20px; background:var(--bg-card); width:100%; text-align:center; }
.clear,.confirm button { height:54px; color:#eb425a; }
.confirm p { padding:16px 14px 5px; }
.confirm button { width:49%; }
.confirm button:first-of-type { color:var(--text-primary); }
.about { margin-top:12vh; text-align:center; }
.about h3 { margin:14px 0 0; }
</style>
