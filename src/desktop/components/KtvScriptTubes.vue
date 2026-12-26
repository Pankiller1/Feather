<script setup lang="ts">
import { useId } from 'vue';

const id = useId();
const tubes = '#' + id + '-tubes';
</script>

<template>
  <g>
    <defs>
      <linearGradient :id="id + '-ink'" x1="0" x2="1" y1="0" y2=".28">
        <stop stop-color="#ff579d" />
        <stop offset=".52" stop-color="#ff64d4" />
        <stop offset="1" stop-color="#bd84ff" />
      </linearGradient>
      <g :id="id + '-tubes'">
        <path d="
          M42 57 C9 63 19 12 78 22 S148 48 181 20
          M110 33 C89 54 74 136 35 143 C5 148 16 119 50 113
          M55 84 C74 77 96 78 120 74
          M91 112 C115 106 151 95 145 79 C140 65 111 84 107 106
          C102 134 135 132 159 99
          M201 87 C199 68 170 78 157 102 C143 130 166 137 185 110 Q197 94 205 78
          M202 84 C185 120 188 141 222 109
          C242 90 277 28 264 26 C252 23 224 84 220 106
          C214 139 241 126 261 102
          M215 62 Q239 63 273 58
          M261 102 C286 74 342 11 318 13 C300 14 275 85 258 126
          C276 99 302 66 314 80 C324 91 285 129 310 126 Q323 125 341 104
          C360 100 382 88 376 78 C367 65 340 89 338 109
          C335 139 380 129 405 82
          C418 58 399 64 404 76 Q409 86 436 79
          C403 114 412 151 480 92
        " />
        <path d="M105 161 Q249 130 417 153" stroke="var(--swash, currentColor)" />
      </g>
    </defs>
    <use :href="tubes" class="shadow-tube" stroke="#240f39" stroke-width="8" y="4" />
    <g class="gas" :stroke="'url(#' + id + '-ink)'">
      <g class="halo">
        <use :href="tubes" stroke-width="28" class="wide" />
        <use :href="tubes" stroke-width="13" class="near" />
      </g>
      <use :href="tubes" stroke-width="8" class="rim" />
      <use :href="tubes" stroke-width="6" />
    </g>
    <use :href="tubes" class="core" stroke="#fffafb" stroke-width="3.8" />
  </g>
</template>

<style scoped>
.shadow-tube { opacity: .48; filter: blur(2px); color: #121331; }
.gas { --swash: #4cecff; }
.halo { opacity: .78; }
.wide { opacity: .65; filter: blur(20px); }
.near { filter: blur(6px); }
.rim { filter: blur(1.7px); }
.core { --swash: #edffff; }
</style>
