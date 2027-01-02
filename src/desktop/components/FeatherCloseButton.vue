<script setup lang="ts">
import { useI18n } from '@/i18n';
import { useDesktopStore } from '../desktopState';

const { t } = useI18n();
const desktop = useDesktopStore();
</script>

<template>
  <button
    type="button" :title="t('desktop.titlebar.close')" :aria-label="t('desktop.titlebar.close')"
    @keydown.space.stop @keydown.enter.stop @click.stop="desktop.runWindowAction('close')"
  />
</template>

<style scoped>
button {
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  cursor: pointer;
}
button::before {
  content: '';
  width: 18px;
  height: 18px;
  background: currentColor;
  -webkit-mask: url('../../../design/feather-air/line/Feather-tray.png') center / contain no-repeat;
  mask: url('../../../design/feather-air/line/Feather-tray.png') center / contain no-repeat;
  pointer-events: none;
  opacity: .72;
  transition: opacity .14s, transform .14s;
}
button:is(:hover, :focus-visible)::before { opacity: 1; transform: scale(1.1); }
button:active::before { transform: scale(.95); }
@media (prefers-reduced-motion: reduce) {
  button::before { transition: none; }
}
</style>
