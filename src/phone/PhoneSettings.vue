<script setup lang="ts">
import { computed, ref } from 'vue';
import { Icon } from '@iconify/vue';
import back from '@iconify/icons-tabler/chevron-left';
import check from '@iconify/icons-tabler/check';
import PhoneChoice from './PhoneChoice.vue';
import { resolveCanvasLyricMetrics } from '@/utils/lyricCanvasEngine';
import { useSettingsStore, type AppIcon, type TransitionModeId } from '@/stores/settings';
import { usePlayerStore } from '@/stores/player';
import type { SleepTimerMode } from '@/types/music';
import { right, audio, lyrics, sync, storage, userSelected } from './symbols';
import paint from '@iconify/icons-tabler/palette';
import PhoneSheet from './PhoneSheet.vue';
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
  ['off', '关闭'], ['track', '本曲后'], ['15', '15 分钟'], ['30', '30 分钟'], ['45', '45 分钟'], ['60', '60 分钟'],
];
const timerChoices = computed(() => {
  const mode = player.sleepTimerMode;
  const rows = timers.map(([value,label]) => ({ value, label }));
  if (!rows.some(row => row.value === mode)) rows.push({ value: mode, label: mode + ' 分钟' });
  return rows;
});
const choices = {
  quality:[
    { value:'128', label:'标准 128 kbps' }, { value:'320', label:'高品 320 kbps' },
    { value:'flac', label:'无损 FLAC' }, { value:'high', label:'母带 Hi-Res' },
  ],
  speed:[0.5, 0.75, 1, 1.25, 1.5, 2].map(value => ({ value, label:value + '×' })),
  appearance:[
    { value:'system', label:'跟随系统' }, { value:'light', label:'浅色' }, { value:'dark', label:'深色' },
  ],
  accent:[
    { value:'dynamic', label:'跟随封面', color:'linear-gradient(135deg,#ffad8f,#af83ea,#51a9ec)' },
    { value:'apple-music-red', label:'音符红', color:'#fa2d48' },
    { value:'moonlit-indigo', label:'月光靛蓝', color:'#3456be' },
  ],
  size:(['standard','large','xlarge'] as const).map((value,i) => ({
    value, label:['标准','大','特大'][i],
    size:resolveCanvasLyricMetrics({ fontSize:value, viewportHeight:window.innerHeight }).mainFontSize,
  })),
  highlight:[{ value:'karaoke', label:'逐字' }, { value:'line', label:'逐行' }],
  hide:[3,5,8,10,15,30,0].map(value => ({ value, label:value ? value + ' 秒' : '从不' })),
  keep:[
    { value:'off', label:'关闭' }, { value:'lyrics', label:'歌词页' }, { value:'both', label:'整个播放页' },
  ],
  cache:([500,1024,2048,4096,0] as const).map(value => ({
    value, label:!value ? '不限' : value === 500 ? '500 MB' : value / 1024 + ' GB',
  })),
} as const;
const durations = computed(() => ['fade', 'natural', 'rhythm'].includes(settings.transitionMode));
const mixing = computed(() => ['loading', 'active'].includes(player.karaoke.status));
const offsetKey = computed(() => player.currentSong?.hash?.toLowerCase() || player.currentSong?.id || '');
const offset = computed(() => settings.getLyricOffset(offsetKey.value));
const seconds = (ms: number) => (ms / 1000).toFixed(1) + ' 秒';

// A configuration change rebuilds the native queue. Commit each drag only once.
const transitionMs = ref(settings.transitionDurationMs || 4500);
const fadeMs = ref(settings.playbackFadeInMs);
function fill(value: number, min: number, max: number) {
  return { '--fill': (value - min) * 100 / (max - min) + '%' };
}
function setMode(mode: TransitionModeId) {
  if (!settings.transitionDurationMs && mode !== 'off' && mode !== 'gapless') settings.transitionDurationMs = 4500;
  settings.transitionMode = mode;
}

const used = ref('读取中…');
const accounts = useAccountsStore();
const me = computed(() => accounts.isLoggedIn ? accounts.activeAccount : null);
const accountOpen = ref(false);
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
const materials = [
  { id:'frosted', label:'柔和磨砂' },
  { id:'liquid', label:'液态玻璃' },
] as const;
const frosted = computed(() => settings.liquidGlassPreset === 'frosted');
const transitionLabel = computed(() => {
  const label = transitions.find(([id]) => id === settings.transitionMode)?.[1];
  if (settings.transitionMode === 'off') return '已关闭衔接';
  return settings.transitionMode === 'fade' ? label : label + '衔接';
});
const menu = computed(() => [
  { key:'audio', title:'播放与音质', hint: transitionLabel.value + ' · ' + player.playbackSpeed + '× 播放', icon:audio, color:'#766cce' },
  { key:'theme', title:'外观与动效', hint: { system:'跟随系统', light:'浅色', dark:'深色' }[settings.appearance] + ' · ' + (frosted.value ? '柔和磨砂' : '液态玻璃'), icon:paint, color:'#dc875b' },
  { key:'lyrics', title:'歌词与显示', hint: (settings.lyricRenderMode === 'karaoke' ? '逐字' : '逐行') + '高亮 · ' + (settings.showTranslation ? '显示翻译' : '隐藏翻译'), icon:lyrics, color:'#299d87' },
  { key:'sync', title:'账号与同步', hint:'每日 VIP · Replay 听歌档案', icon:sync, color:'#4485dc' },
  { key:'cache', title:'存储与缓存', hint: '音频缓存 · ' + used.value, icon:storage, color:'#758298' },
  { key:'about', title:'关于 Feather', hint: 'Android · ' + props.version, icon:null, color:'transparent' },
] as const);
const sub = ref<typeof menu.value[number]['key']>();
const clearing = ref(false);
const confirm = ref(false);
function goBack() {
  if (accountOpen.value) accountOpen.value = false;
  else if (forgetPeer.value) forgetPeer.value = '';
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
    <header :inert="accountOpen">
      <button class="round-tool" aria-label="返回" @click="goBack() || emit('close')"><Icon :icon="back" /></button>
      <h1 :class="{ main:!sub }">{{ menu.find(m => m.key === sub)?.title || '设置' }}</h1>
    </header>
    <div :key="sub || 'main'" class="scroll" :inert="accountOpen" :class="{ secondary:sub }">
      <div class="content">
        <template v-if="!sub">
          <button class="identity page-glass" @click="me ? accountOpen = true : ui.loginModalOpen = true">
            <span class="avatar"><img v-if="me?.avatar" :src="me.avatar" alt="" /><Icon v-else :icon="userSelected" /></span>
            <span class="person">
              <b>{{ me?.nickname || (me ? '酷狗音乐' : '登录酷狗音乐') }}</b>
              <small>{{ me ? '管理账号' : '同步喜欢的歌曲和歌单' }}</small>
            </span>
            <strong v-if="me?.isVip">VIP</strong>
            <Icon :icon="right" />
          </button>
          <template v-for="(group,i) in [menu.slice(0,3),menu.slice(3)]" :key="i">
            <h2>{{ i ? '应用管理' : '播放体验' }}</h2>
            <section class="group page-glass">
              <button v-for="item in group" :key="item.key" :data-setting="item.key" @click="sub = item.key">
                <span v-if="item.icon" class="symbol" :style="{ backgroundColor:item.color }"><Icon :icon="item.icon" /></span>
                <PureToneMark v-else :size="40" />
                <span class="copy"><b>{{ item.title }}</b><small>{{ item.hint }}</small></span>
                <Icon :icon="right" />
              </button>
            </section>
          </template>
        </template>
        <template v-else-if="sub === 'sync'">
          <h2>酷狗音乐</h2>
          <section class="page-glass">
            <label>每日自动领取 VIP<input type="checkbox" v-model="settings.autoKugouVip" /></label>
          </section>
          <p role="status">{{ vip }}。领取资格以酷狗返回结果为准。</p>
          <h2>Replay 听歌档案</h2>
          <section class="sync page-glass">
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
          <section class="page-glass">
            <div class="modes">
              <button v-for="[id,title] in transitions" :key="id" :aria-pressed="settings.transitionMode === id"
                @click="setMode(id)">{{ title }}</button>
            </div>
            <label v-if="durations" class="slider">
              <span>{{ settings.transitionMode === 'fade' ? '淡入淡出时长' : '过渡时长' }}</span>
              <output>{{ seconds(transitionMs) }}</output>
              <input type="range" min="1500" max="10000" step="500" v-model.number="transitionMs" :style="fill(transitionMs,1500,10000)"
                @change="settings.transitionDurationMs = transitionMs" @pointercancel="transitionMs = settings.transitionDurationMs" />
            </label>
            <label v-if="settings.transitionMode === 'rhythm'">节拍同步<input type="checkbox" v-model="settings.transitionBeatSync" /></label>
            <label>播放时淡入<input type="checkbox" v-model="settings.playbackFadeInEnabled" /></label>
            <label v-if="settings.playbackFadeInEnabled" class="slider">
              <span>淡入时长</span><output>{{ seconds(fadeMs) }}</output>
              <input type="range" min="500" max="3000" step="100" v-model.number="fadeMs" :style="fill(fadeMs,500,3000)"
                @change="settings.playbackFadeInMs = fadeMs" @pointercancel="fadeMs = settings.playbackFadeInMs" />
            </label>
          </section>
          <p v-if="mixing">K 歌期间暂停歌曲间的交叉淡入淡出。</p>
          <h2>音频与播放</h2>
          <section class="page-glass">
            <PhoneChoice title="优先音质" :options="choices.quality" v-model="settings.quality" :disabled="mixing" />
            <label>音量均衡<input type="checkbox" v-model="settings.volumeLeveling" /></label>
            <label v-if="settings.volumeLeveling" class="slider">
              <span>目标响度</span><output>{{ settings.volumeTargetLufs }} LUFS</output>
              <input v-model.number="settings.volumeTargetLufs" type="range" min="-24" max="-8" step="1" :style="fill(settings.volumeTargetLufs,-24,-8)" />
            </label>
            <PhoneChoice title="播放速度" :options="choices.speed" :model-value="player.playbackSpeed" @update:model-value="player.setPlaybackSpeed($event)" />
            <PhoneChoice title="定时停止" :options="timerChoices" :model-value="player.sleepTimerMode" @update:model-value="player.setSleepTimer($event)" />
          </section>
        </template>
        <template v-else-if="sub === 'theme'">
          <h2>外观</h2>
          <section class="page-glass">
            <PhoneChoice title="界面模式" :options="choices.appearance" v-model="settings.appearance" />
            <PhoneChoice title="主题色" :options="choices.accent" v-model="settings.accentMode" />
            <label>界面动效<input v-model="motion" type="checkbox" /></label>
          </section>
          <h2>界面材质</h2>
          <section class="materials page-glass" aria-label="界面材质">
            <button v-for="item in materials" :key="item.id" :class="item.id"
              :aria-pressed="frosted === (item.id === 'frosted')" @click="settings.liquidGlassPreset = item.id">
              <span class="sample" aria-hidden="true"><i /></span>
              <span class="option-name">{{ item.label }}<Icon v-if="frosted === (item.id === 'frosted')" :icon="check" /></span>
            </button>
          </section>
          <h2>「我的」页面</h2>
          <section class="page-glass">
            <label>显示喜欢的歌手<input type="checkbox" v-model="settings.phoneShowArtists" /></label>
            <label>显示收藏的专辑<input type="checkbox" v-model="settings.phoneShowAlbums" /></label>
          </section>
          <h2>应用图标</h2>
          <section class="icons page-glass" aria-label="应用图标">
            <button v-for="icon in icons" :key="icon.id" :aria-pressed="settings.appIcon === icon.id"
              :disabled="switchingIcon" @click="setIcon(icon.id)">
              <img :src="icon.image" alt="" width="58" height="58" />
              <span class="option-name">{{ icon.label }}<Icon v-if="settings.appIcon === icon.id" :icon="check" /></span>
            </button>
          </section>
        </template>
        <template v-else-if="sub === 'lyrics'">
          <h2>歌词样式</h2>
          <section class="page-glass">
            <PhoneChoice title="歌词大小" :options="choices.size" v-model="settings.lyricFontSize" />
            <PhoneChoice title="高亮方式" :options="choices.highlight" v-model="settings.lyricRenderMode" />
            <label>显示音译 / 罗马音<input type="checkbox" v-model="settings.showRomanization" /></label>
            <label>显示翻译<input type="checkbox" v-model="settings.showTranslation" /></label>
          </section>
          <h2>播放页</h2>
          <section class="page-glass">
            <PhoneChoice title="自动隐藏播放控件" :options="choices.hide" v-model="settings.phoneLyricIdleSeconds" />
            <PhoneChoice title="播放时保持亮屏" :options="choices.keep" v-model="settings.keepScreenOnMode" />
            <div v-if="offsetKey" class="offset">本曲歌词时间
              <button aria-label="歌词提前 0.1 秒" @click="settings.adjustLyricOffset(offsetKey, 100)">−</button>
              <button aria-label="重置歌词时间" @click="settings.resetLyricOffset(offsetKey)">{{ seconds(-offset) }}</button>
              <button aria-label="歌词延后 0.1 秒" @click="settings.adjustLyricOffset(offsetKey, -100)">＋</button>
            </div>
          </section>
          <h2>系统歌词</h2>
          <section class="page-glass">
            <label>ColorOS 流体云歌词<input type="checkbox" v-model="settings.colorOsLyrics" /></label>
            <label>锁屏歌词<input type="checkbox" v-model="settings.showLockScreenLyrics" /></label>
          </section>
          <p>流体云需要系统支持。锁屏歌词会在系统媒体卡片上显示当前歌词，可能替代歌手名。两者都跟随本曲歌词时间设置。</p>
        </template>
        <template v-else-if="sub === 'cache'">
          <h2>音频缓存</h2>
          <section class="page-glass">
            <label>已占用 <output>{{ used }}</output></label>
            <PhoneChoice title="缓存上限" :options="choices.cache" v-model="settings.audioCacheMaxMb" />
          </section>
          <button v-if="!confirm" class="clear page-glass" :disabled="clearing" @click="confirm = true">{{ clearing ? '正在清理…' : '清理音频缓存' }}</button>
          <div v-else class="confirm page-glass">
            <p>清理后再次播放需要重新加载，歌单和设置会保留。</p>
            <button @click="confirm = false">取消</button><button @click="clearCache">确认清理</button>
          </div>
        </template>
        <div v-else class="about">
          <PureToneMark :size="86" /><h3>Feather</h3><p>Android · {{ version }}</p>
        </div>
      </div>
    </div>
    <Transition name="lg-modal" appear>
      <PhoneSheet v-if="accountOpen" title="酷狗音乐" class="account-sheet" @close="accountOpen = false">
        <div class="profile">
          <b>{{ me?.nickname }}</b>
          <button @click="accountOpen = false; ui.loginModalOpen = true">登录其他账号</button>
          <button v-if="me" @click="accounts.removeAccount(me.userid); accountOpen = false">退出当前账号</button>
        </div>
      </PhoneSheet>
    </Transition>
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
.preferences {
  --gutter:clamp(14px,4.6vw,21px);
  position:absolute; inset:0; z-index:6; display:flex; flex-direction:column; color:var(--text-primary);
  background:radial-gradient(ellipse 99% 49% at 95% -6%,rgba(var(--accent-rgb),var(--page-light)),transparent),
    radial-gradient(ellipse 82% 58% at -14% 18%,#8a9ee820,transparent),var(--bg-grouped);
}
header,.content { width:100%; max-width:620px; margin-inline:auto; padding-inline:var(--edge); }
header { position:relative; flex:none; padding-block:calc(12px + var(--safe-top)) 12px; display:flex; align-items:center; gap:15px; }
.identity { width:100%; padding:15px var(--gutter); display:flex; align-items:center; gap:14px; border-radius:23px; text-align:left; margin-top:8px; }
.avatar { width:54px; height:54px; flex:none; border-radius:50%; background:rgba(var(--accent-rgb),.12); color:var(--ink); display:grid; place-items:center; overflow:hidden; font-size:29px; }
.avatar img { width:100%; height:100%; object-fit:cover; }
.person { min-width:0; flex:1; }
.person b { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:19px; }
.person small,.identity > svg { color:var(--text-secondary); }
.person small { display:block; margin-top:3px; font-size:13px; }
.identity strong { padding:3px 8px; border-radius:9px; background:linear-gradient(120deg,#ffe7be,#edc785); color:#704218; font-size:12px; }
.account-sheet { z-index:2; }
.profile { display:grid; gap:14px; padding-bottom:14px; }
.profile button { height:46px; border-radius:14px; background:var(--bg-subtle); }
.profile button:last-child { color:var(--tone-danger-fg); }
h1 { position:absolute; inset-inline:64px; text-align:center; font-size:18px; font-weight:650; }
h1.main { position:static; font-size:28px; font-weight:720; letter-spacing:-.6px; }
.scroll { flex:1; overflow-y:auto; overscroll-behavior:contain; padding-bottom:var(--safe-bottom); }
.scroll::-webkit-scrollbar { display:none; }
.content { padding-bottom:30px; animation:arrive .26s var(--spring); }
.secondary .content { --enter:14px; }
@keyframes arrive { from { opacity:0; transform:translateX(var(--enter,-12px)); } }
h2 { font-size:14px; font-weight:550; margin:24px 10px 9px; color:var(--text-secondary); }
h2:first-child { margin-top:10px; }
.content > section { border-radius:23px; padding:0 var(--gutter); overflow:hidden; }
.content > .group { padding:0; }
.group button { position:relative; display:flex; width:100%; align-items:center; text-align:left; min-height:clamp(70px,9.7vh,82px); gap:14px; padding:12px var(--gutter); transition:background-color .18s; }
.group button + button::before { content:""; position:absolute; top:0; left:calc(var(--gutter) + 54px); right:var(--gutter); height:1px; background:var(--hairline); }
.symbol { flex:none; width:40px; height:40px; border-radius:14px; display:grid; place-items:center; font-size:23px; color:white;
  background-image:linear-gradient(148deg,#ffffff52,transparent 50%,#21274b1c);
  box-shadow:inset 0 1px 1px #ffffff57,inset 0 -1px 1px #00000015,0 3px 6px #19182b14; }
.copy { min-width:0; }
.group b { font-weight:610; font-size:16px; }
.group small { display:block; font-size:13px; color:var(--text-secondary); margin-top:3px; line-height:1.45; }
.group button > svg { flex:none; margin-left:auto; font-size:17px; color:var(--text-tertiary); }
.group button:active { background:var(--bg-subtle); }
.group button > :first-child, header button, .modes button { transition:transform .22s var(--spring); }
.group button:active > :first-child, header button:active,.modes button:active { transform:scale(.93); }
label,.offset { display:flex; align-items:center; min-height:55px; font-size:15px; font-weight:500; }
.content section > :is(label,.offset,.choice) + :is(label,.offset,.choice) { border-top:1px solid var(--hairline); }
input[type=checkbox] { position:relative; appearance:none; flex:none; width:46px; height:28px; border-radius:18px; background:#85859150; margin-left:auto; transition:background .2s; box-shadow:inset 0 1px 2px #0001; }
input[type=checkbox]:checked { background:var(--accent); }
input[type=checkbox]::after { content:''; position:absolute; top:3px; left:3px; width:22px; height:22px; background:white; border-radius:50%; box-shadow:0 1px 4px #0003; transition:transform .24s var(--spring); }
input[type=checkbox]:checked::after { transform:translateX(18px); }
.slider { flex-wrap:wrap; padding-top:13px; }
output { margin-left:auto; color:var(--text-secondary); font-size:14px; font-variant-numeric:tabular-nums; }
input[type=range] { width:100%; height:44px; margin:0; appearance:none; background:transparent; }
input[type=range]::-webkit-slider-runnable-track { height:5px; border-radius:5px;
  background:linear-gradient(to right,var(--accent) var(--fill),var(--bg-subtle) var(--fill)); }
input[type=range]::-webkit-slider-thumb { appearance:none; width:22px; height:22px; margin-top:-8.5px;
  border-radius:50%; background:white; box-shadow:0 1px 5px #15193233,0 0 0 1px #1519320d; transition:transform .2s; }
input[type=range]:active::-webkit-slider-thumb { transform:scale(1.12); }
.modes { display:flex; margin:13px -6px 4px; padding:3px; border-radius:15px; background:var(--bg-subtle); }
.modes button { flex:1; min-height:40px; font-size:14px; border-radius:12px; white-space:nowrap; }
.modes button:nth-child(3) { flex:1.6; }
.modes button[aria-pressed=true] { background:var(--control-material); box-shadow:var(--control-shadow); font-weight:630; }
.offset button { min-width:40px; height:44px; color:var(--ink); }
.offset button:first-child { margin-left:auto; }
.offset button:nth-child(2) { width:65px; font-size:14px; font-variant-numeric:tabular-nums; }
p { font-size:13px; color:var(--text-secondary); padding:9px 8px 0; line-height:1.6; }

.content .icons,.content .materials { display:flex; padding:9px; gap:8px; }
.icons button,.materials button { flex:1; min-width:0; display:grid; justify-items:center; gap:9px; padding:13px 8px; border-radius:16px; font-size:14px; transition:background-color .2s; }
.option-name { position:relative; }
.option-name svg { position:absolute; left:calc(100% + 4px); top:50%; transform:translateY(-50%); color:var(--ink); }
.icons button[aria-pressed=true],.materials button[aria-pressed=true] { font-weight:620; }
.icons img { border-radius:14px; box-shadow:0 3px 9px #15142717,inset 0 0 0 1px var(--hairline); }
.sample { width:100%; max-width:170px; height:62px; display:grid; place-items:center; border-radius:11px; overflow:hidden;
  background:radial-gradient(ellipse at 17% 100%,#ffb49d,transparent 64%),linear-gradient(138deg,#c99acb 16%,#8374d6 50%,#8bcaff 92%); }
.sample i { display:flex; align-items:center; gap:7px; width:83%; height:34px; border-radius:20px; padding:0 8px; border:1px solid #ffffffaa;
  background:linear-gradient(155deg,#ffffff9c,#ffffff22 46%,#ffffff77); box-shadow:0 4px 9px #41357735,inset 0 1px 3px white; }
.frosted > .sample i { background:#f9f8fce0; box-shadow:0 3px 6px #5442761f; border-color:#ffffff36; }
.sample i::before,.sample i::after { content:""; border-radius:6px; width:19px; height:19px; background:#655498a6; }
.sample i::after { width:44%; height:4px; background:#342d6275; }
.clear,.confirm { border-radius:18px; margin-top:20px; width:100%; text-align:center; }
.clear,.confirm button { height:54px; color:var(--tone-danger-fg); }
.confirm p { padding:16px 14px 5px; }
.confirm button { width:49%; }
.confirm button:first-of-type { color:var(--text-primary); }
.about { margin-top:12vh; text-align:center; }
.about h3 { margin-top:14px; font-size:30px; font-weight:720; letter-spacing:-1px; }
</style>
