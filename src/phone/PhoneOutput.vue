<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { registerPlugin } from '@capacitor/core';
import { Icon } from '@iconify/vue';
import speaker from '@iconify/icons-tabler/device-speaker';
import headphones from '@iconify/icons-tabler/headphones';
import bluetooth from '@iconify/icons-tabler/bluetooth';
import plug from '@iconify/icons-tabler/plug';
import phone from '@iconify/icons-tabler/device-mobile';
import devices from '@iconify/icons-tabler/devices';
import check from '@iconify/icons-tabler/check';
import { useUiStore } from '@/stores/ui';

const kinds = {
  speaker:['本机扬声器',phone], wired:['有线耳机',headphones], usb:['USB DAC',plug], usbHeadset:['USB 耳机',headphones],
  btHeadset:['蓝牙耳机',headphones], btSpeaker:['蓝牙音箱',speaker], bluetooth:['蓝牙音频',bluetooth],
  hdmi:['HDMI',plug], line:['音频线',plug], other:['音频设备',devices],
} as const;
interface Route { id:string; name:string; kind:keyof typeof kinds; active:boolean }
interface Snapshot { routes:Route[]; volume:number; max:number; min:number; fixed:boolean; canIdentify:boolean }
const output = registerPlugin<{
  read(): Promise<Snapshot>;
  volume(options:{ id:string; value:number }):Promise<void>;
  transfer(options:{ id:string }):Promise<{sent:boolean}>;
  openSystem(): Promise<void>;
  identify(): Promise<void>;
  stop(): Promise<void>;
}>('AudioOutput');
const ui = useUiStore();
const state = shallowRef<Snapshot>();
const current = computed(() => state.value?.routes.find(r => r.active));
const failed = ref(false);
const pending = ref('');
const preview = ref<number>();
let deadline = 0;
let alive = true;
let reading = false;
let timer: ReturnType<typeof setTimeout>;

async function refresh() {
  if (!alive || reading || document.hidden) return;
  clearTimeout(timer);
  reading = true;
  try {
    const next = await output.read();
    if (!alive) return;
    if (current.value?.id !== next.routes.find(r => r.active)?.id) preview.value = undefined;
    state.value = next;
    failed.value = false;
    if (next.routes.some(r => r.active && r.id === pending.value)) pending.value = '';
    if (pending.value && performance.now() > deadline) await systemPanel();
  } catch { failed.value = true; }
  finally {
    reading = false;
    if (alive && !document.hidden) timer = setTimeout(refresh, pending.value ? 250 : 750);
  }
}
async function systemPanel() {
  pending.value = '';
  try { await output.openSystem(); }
  catch { ui.showToast('请从系统控制中心切换输出设备'); }
}
async function select(row:Route) {
  if (row.active || pending.value) return;
  pending.value = row.id;
  deadline = performance.now() + 2500;
  const result = await output.transfer({ id:row.id }).catch(() => null);
  if (!alive || !pending.value) return;
  if (!result?.sent) await systemPanel();
  else void refresh();
}
async function change() {
  const id = current.value?.id;
  const value = preview.value;
  if (id && value != null) {
    try { await output.volume({ id, value }); }
    catch { ui.showToast('系统未允许调整此设备的音量'); }
  }
  preview.value = undefined;
  void refresh();
}
async function identify() {
  await output.identify().catch(() => ui.showToast('无法读取蓝牙设备类型'));
  void refresh();
}
function visibility() {
  if (document.hidden) {
    clearTimeout(timer);
    pending.value = '';
    void output.stop().catch(() => {});
  } else void refresh();
}
document.addEventListener('visibilitychange', visibility);
void refresh();
onBeforeUnmount(() => {
  alive = false;
  clearTimeout(timer);
  document.removeEventListener('visibilitychange', visibility);
  void output.stop().catch(() => {});
});
</script>

<template>
  <div class="outputs">
    <p v-if="failed" class="phone-note">无法读取音频设备</p>
    <template v-else-if="state">
      <button v-for="row in state.routes" :key="row.id" :aria-pressed="row.active" :disabled="!!pending || row.active" @click="select(row)">
        <Icon :icon="kinds[row.kind][1]" />
        <span><b>{{ row.name || kinds[row.kind][0] }}</b>
          <small>{{ row.active ? '当前输出' : pending === row.id ? '正在切换…' : '可选设备' }}{{ row.name && row.name !== kinds[row.kind][0] ? ' · ' + kinds[row.kind][0] : '' }}</small>
        </span>
        <Icon v-if="row.active" :icon="check" />
      </button>
      <label v-if="current">
        设备音量 <span>{{ state.fixed ? '系统固定音量' : (preview ?? state.volume) + ' / ' + state.max }}</span>
        <input type="range" aria-label="设备音量" :disabled="state.fixed || !!pending" :min="state.min" :max="state.max"
          :value="preview ?? state.volume" @input="preview = ($event.target as HTMLInputElement).valueAsNumber"
          @change="change" @pointercancel="preview = undefined" />
      </label>
      <button v-if="!state.canIdentify" class="link" @click="identify">允许识别附近的蓝牙设备</button>
    </template>
    <p v-else class="phone-note">正在读取设备…</p>
    <button class="link" @click="systemPanel"><Icon :icon="devices" />系统音频输出</button>
  </div>
</template>

<style scoped>
button { display:flex; align-items:center; width:100%; text-align:left; padding:10px 14px; gap:14px; min-height:48px; border-radius:17px; }
button[aria-pressed=true] { color:var(--ink); background:var(--bg-subtle); opacity:1; }
button svg { font-size:24px; flex:none; }
button span { min-width:0; flex:1; }
b,small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
small { font-size:13px; color:var(--text-secondary); margin-top:3px; }
label { display:block; margin:20px 12px 8px; font-size:14px; }
label span { float:right; font-variant-numeric:tabular-nums; color:var(--text-secondary); }
input { width:100%; height:44px; accent-color:var(--ink); }
.link { justify-content:center; font-size:15px; color:var(--ink); }
</style>
