<script setup lang="ts">
import { ref } from 'vue';
defineProps<{ src?: string; index: number }>();
const broken = ref('');
</script>

<template>
  <span class="album" :style="{ '--hue': (index * 67 + 31) % 360 }">
    <span class="disc"></span>
    <img v-if="src && broken !== src" :src="src" alt="" referrerpolicy="no-referrer" @error="broken=src" />
  </span>
</template>

<style scoped>
.album { width:100%; aspect-ratio:1; position:relative; display:grid; place-items:center; overflow:hidden; border-radius:6%; background:linear-gradient(135deg,hsl(var(--hue) 52% 80%),hsl(calc(var(--hue) + 45) 63% 37%)); }
.disc { width:84%; aspect-ratio:1; border-radius:50%; background:radial-gradient(circle,#222 2%,white 2.5%,hsl(var(--hue) 67% 55%) 3% 30%,transparent 30.5%),conic-gradient(from 42deg,#fff2,#fff0,#fff3,#fff0,#fff2),repeating-radial-gradient(#151519 0 1%,#27242a 1.4% 2%); }
img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
</style>
