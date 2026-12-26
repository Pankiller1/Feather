<script setup lang="ts">
import { useId } from 'vue';

const id = useId();
const tubes = '#' + id + '-tubes';
</script>

<template>
  <g>
    <defs>
      <path :id="id + '-e'" d="
        M538 710 V535 Q538 522 551 522 H711 Q724 522 724 535 V563 Q724 576 711 576
        H607 Q594 576 594 589 V692 Q594 705 607 705 H683 Q696 705 696 718
        V745 Q696 758 683 758 H607 Q594 758 594 771 V874 Q594 887 607 887
        H711 Q724 887 724 900 V927 Q724 940 711 940 H551 Q538 940 538 927 V754
      " />
      <g :id="id + '-tubes'">
        <path stroke="var(--gold)" d="
          M1007 1090 H289 A96 96 0 0 1 193 994 V501 A96 96 0 0 1 289 405
          H2015 A96 96 0 0 1 2111 501 V926
        " />
        <g stroke="currentColor">
          <path d="
            M300 710 V535 Q300 522 313 522 H472 Q485 522 485 535 V563 Q485 576 472 576
            H369 Q356 576 356 589 V692 Q356 705 369 705 H445 Q458 705 458 718
            V745 Q458 758 445 758 H369 Q356 758 356 771 V927 Q356 940 343 940
            H313 Q300 940 300 927 V754
          " />
          <use :href="'#' + id + '-e'" />
          <path d="
            M769 925 L853 534 Q856 522 868 522 H918 Q930 522 933 534 L1017 925
            Q1020 940 1006 940 H970 Q962 940 959 930 L941 854 Q939 843 928 843
            H857 Q847 843 845 854 L826 930 Q823 940 815 940 H780 Q766 940 769 925 Z
            M853 789 L891 607 M904 652 L930 778 Q933 791 920 791 H892
          " />
          <path d="
            M1090 939 V589 Q1090 576 1077 576 H1023 Q1010 576 1010 563 V535
            Q1010 522 1023 522 H1211 Q1224 522 1224 535 V563 Q1224 576 1211 576
            H1159 Q1146 576 1146 589 V927 Q1146 939 1132 939
          " />
          <path d="
            M1275 710 V535 Q1275 522 1288 522 H1317 Q1330 522 1330 535 V692
            Q1330 705 1343 705 H1415 Q1428 705 1428 692 V535 Q1428 522 1441 522
            H1471 Q1484 522 1484 535 V927 Q1484 940 1471 940 H1441
            Q1428 940 1428 927 V771 Q1428 758 1415 758 H1343 Q1330 758 1330 771
            V927 Q1330 940 1317 940 H1288 Q1275 940 1275 927 V754
          " />
          <use :href="'#' + id + '-e'" x="1014" />
          <path d="
            M1793 939 V535 Q1793 522 1806 522 H1906 C1963 522 2002 560 2002 615
            V682 Q2002 736 1957 761 Q1946 767 1951 779 L2007 925 Q2013 940 1999 940
            H1962 Q1953 940 1949 930 L1896 788 Q1893 779 1882 779
            M1832 939 Q1847 939 1847 926 V779
            M1847 725 V589 Q1847 576 1860 576 H1902 Q1946 576 1946 620 V681
            Q1946 725 1902 725 H1888
          " />
        </g>
        <path stroke="var(--cyan)" d="
          M1260 1152 C1289 1151 1323 1120 1327 1099
        " />
        <path stroke="var(--violet)" d="
          M1336 1153 C1378 1104 1362 1108 1416 1085
          M1336 1164 C1380 1165 1437 1091 1480 1075 C1497 1069 1500 1084 1484 1100
        " />
        <path stroke="var(--cyan)" d="
          M1458 1163 C1476 1163 1511 1101 1571 1082 C1609 1070 1643 1078 1697 1057
          C1716 1050 1724 1067 1710 1081 C1689 1104 1677 1133 1661 1153
          M1662 1168 C1690 1178 1727 1096 1783 1058 C1822 1031 1853 1032 1907 1013
          C1926 1007 1935 1024 1920 1040 C1885 1076 1885 1106 1864 1129
        " />
        <path stroke="var(--violet)" d="
          M1904 1088 C1936 1084 1958 1006 2042 997 L2130 987
          Q2169 983 2161 1027 C2148 1096 2095 1158 2028 1158
        " />
        <path stroke="var(--cyan)" d="
          M2073 1174 C1999 1247 1945 1247 1859 1224 C1831 1216 1828 1236 1854 1245
          L1907 1263 C1928 1269 1926 1287 1907 1297
          C1793 1358 1696 1365 1608 1297 L1580 1277
          C1560 1263 1551 1282 1567 1295 L1618 1336 Q1643 1359 1607 1363
          C1478 1374 1448 1273 1398 1254
        " />
        <path stroke="var(--violet)" d="
          M1322 1238 C1358 1259 1368 1336 1410 1342 Q1444 1345 1407 1305
          M1256 1209 Q1285 1236 1292 1294
        " />
        <path stroke="var(--gold)" d="M1073 1097 C1363 1250 1703 1295 2047 1089" />
      </g>
    </defs>

    <g class="gas">
      <g class="halo">
        <use :href="tubes" stroke-width="72" class="wide" />
        <use :href="tubes" stroke-width="38" class="near" />
      </g>
      <use :href="tubes" stroke-width="31" class="rim" />
      <use :href="tubes" stroke-width="26" class="glass" />
      <use :href="tubes" stroke-width="21" />
    </g>
    <g class="core">
      <use :href="tubes" stroke-width="14" class="hot" />
      <use :href="tubes" stroke-width="9" class="white" y="-1" />
    </g>
  </g>
</template>

<style scoped>
.gas { color: #ff1675; --gold: #ffa42b; --cyan: #08e8f7; --violet: #8564ff; }
.glass { color: #ff81b8; --gold: #ffd181; --cyan: #8dfaff; --violet: #bdacff; }
.hot { color: #ffb6d4; --gold: #ffe6ad; --cyan: #9dffff; --violet: #c7daff; }
.white { color: #fff4fb; --gold: #fff9df; --cyan: #f0ffff; --violet: #e4faff; }

/* Bloom follows the tubes only. Keep the gaps completely open to Flow. */
.halo { opacity: .78; }
.wide { opacity: .38; filter: blur(55px); }
.near { filter: blur(21px); }
.rim { filter: blur(9px); }
</style>
