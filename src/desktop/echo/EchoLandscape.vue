<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ month:number; hours?:number[]; bare?:boolean }>();
const peak = computed(()=>Math.max(...(props.hours || []),1));
const ridge = (i:number) => Array.from({length:39},(_,j)=>{
  const x = j*10-10;
  const y = i*30+69+17*Math.sin(x/62+i*3+props.month*.6)+7*Math.cos(x/35+i*3);
  return (j?'L':'M') + x + ' ' + y.toFixed(1);
}).join('');
const wave = computed(()=>[0,1,2].map(ridge));
const water = computed(()=>[4,6,7,11].includes(props.month));
</script>

<template>
  <svg viewBox="0 0 360 190" preserveAspectRatio="none" aria-hidden="true" class="land">
    <circle v-if="!bare" :cx="month%2?259:92" cy="58" r="43" fill="var(--sun)"/>
    <g v-if="!bare && [0,8,9,12].includes(month)" fill="currentColor">
      <circle v-for="i in 24" :key="i" :cx="i*127%360" :cy="i*i*13%84" :r="i%3?0.8:1.8"/>
    </g>
    <g v-else-if="month===4" stroke="currentColor" opacity=".55">
      <path v-for="i in 28" :key="i" :d="'M'+(i*47%376)+' '+(i*i*17%88)+'l-5 12'"/>
    </g>
    <g v-else-if="!bare" :transform="month%2?'translate(50,26)':'translate(210,26)'" fill="currentColor">
      <path v-for="n in 3" :key="n" d="M-29-8Q-16-9 0 0Q19-13 31-9Q16-8 0 5Q-15-5-29-8"
        :transform="'translate('+((n-1)*36)+' '+[21,0,11][n-1]+') scale('+[.53,.9,.35][n-1]+')'"/>
    </g>
    <g v-for="(line,i) in wave" :key="i">
      <path :d="line+'V202H-10Z'" :fill="['var(--far)','var(--near)','var(--base)'][i]"/>
      <path v-for="k in 10" :key="k" :d="line" :transform="'translate(0 '+k*3+')'" fill="none"
        stroke="var(--line)" :opacity=".68-k*.06" stroke-width="1.1"/>
    </g>
    <g v-if="hours">
      <rect y="185" width="360" height="6" fill="var(--base)"/>
      <g v-for="(h,i) in hours" :key="i" :transform="'translate('+(6+i*14.5)+',186)'">
        <g class="tower" :style="{'--delay':(200+i*23)+'ms'}">
          <rect width="12" :height="4+100*h/peak" :y="-4-100*h/peak" fill="var(--base)"/>
          <rect v-for="j in Math.round(10*h/peak)" :key="j" x="3.5" :y="-j*10" width="5" height="5"
            :fill="h===peak?'#ffcd73':'var(--line)'" :opacity="h===peak?1:(i+j)%3?.55:.15"/>
        </g>
      </g>
    </g>
    <g v-else-if="water">
      <rect y="120" width="360" height="70" fill="var(--base)"/>
      <path v-for="n in 14" :key="n" :d="'M'+((month%2?259:92)-50+n*3+Math.sin(n*7)*8)+' '+(118+n*5)+'h'+(93-n*6)" stroke="var(--sun)" stroke-width="2"/>
      <path d="M176 129l-42 0-13-8h69z M159 84v32h-30z M164 94l18 22h-18z" fill="var(--line)"/>
    </g>
  </svg>
</template>

<style scoped>
.land { display:block; width:100%; height:auto; overflow:visible; }
@media(prefers-reduced-motion:no-preference){
  .tower { animation:rise .55s var(--delay) cubic-bezier(.15,.7,.22,1) both; }
}
@keyframes rise { from { transform:scaleY(0); } }
</style>
