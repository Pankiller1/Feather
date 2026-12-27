<script setup lang="ts">
import { useId } from 'vue';

const id = useId();
const tubes = '#' + id + '-tubes';
const plumes = '#' + id + '-plumes';
</script>

<template>
  <g>
    <defs>
      <filter :id="id + '-bloom'" x="-15%" y="-30%" width="130%" height="160%" color-interpolation-filters="sRGB">
        <feGaussianBlur stdDeviation="44" />
      </filter>
      <filter :id="id + '-glow'" x="-10%" y="-16%" width="120%" height="132%" color-interpolation-filters="sRGB">
        <feGaussianBlur stdDeviation="16" />
      </filter>
      <path :id="id + '-e'" d="
        M648 850 V731 Q648 716 663 716 H783 Q797 716 797 730 V742 Q797 756 783 756
        H704 Q690 756 690 770 V836 Q690 850 704 850 H764 Q778 850 778 864
        V876 Q778 890 764 890 H704 Q690 890 690 904 V971 Q690 985 704 985
        H783 Q797 985 797 999 V1012 Q797 1026 783 1026 H663 Q648 1026 648 1011 V890
      " />
      <g :id="id + '-tubes'">
        <!-- Both frames open onto the quill. The space between them is transparent. -->
        <path stroke="var(--indigo)" d="
          M1422 1258 H382 A94 94 0 0 1 288 1164 V574 A94 94 0 0 1 382 480
          H1922 A94 94 0 0 1 2016 574 V919
        " />
        <path stroke="var(--gold)" d="
          M1382 1213 H387 A55 55 0 0 1 332 1158 V580 A55 55 0 0 1 387 525
          H1916 A55 55 0 0 1 1971 580 V962
        " />

        <path stroke="var(--gold)" d="
          M460 1024 Q455 1021 455 1012 V731 Q455 716 470 716 H591 Q605 716 605 730
          V742 Q605 756 591 756 H512 Q497 756 497 771 V836 Q497 850 511 850 H572
          Q586 850 586 864 V876 Q586 890 572 890 H511 Q497 890 497 904
          V1012 Q497 1021 491 1024
        " />
        <use :href="'#' + id + '-e'" stroke="var(--coral)" />
        <path stroke="var(--rose)" d="
          M836 1025 Q829 1022 832 1010 L905 731 Q909 716 923 716 H941 Q955 716 959 731
          L1031 1010 Q1035 1026 1019 1026 H1002 Q991 1026 988 1014 L974 965
          Q971 954 960 954 H923 M890 954 L874 1014 Q871 1024 864 1026
          M898 913 L927 795 Q932 782 937 795 L962 901 Q965 914 952 914 H927
        " />
        <path stroke="var(--pink)" d="
          M1095 756 H1040 Q1026 756 1026 742 V730 Q1026 716 1040 716 H1190
          Q1204 716 1204 730 V742 Q1204 756 1190 756 H1137
          M1095 784 V1012 Q1095 1021 1101 1025 M1137 784 V1012 Q1137 1021 1131 1025
        " />
        <path stroke="var(--orchid)" d="
          M1244 730 Q1244 716 1258 716 H1272 Q1286 716 1286 730 V836
          Q1286 850 1300 850 H1360 Q1374 850 1374 836 V730 Q1374 716 1388 716
          H1401 Q1415 716 1415 730 V1012 Q1415 1026 1401 1026 H1388
          Q1374 1026 1374 1012 V904 Q1374 890 1360 890 H1300 Q1286 890 1286 904
          V1012 Q1286 1026 1272 1026 H1258 Q1244 1026 1244 1012 Z
        " />
        <use :href="'#' + id + '-e'" x="825" stroke="var(--violet)" />
        <path stroke="var(--cyan)" d="
          M1674 1025 Q1669 1022 1669 1012 V731 Q1669 716 1684 716 H1748
          C1810 716 1842 757 1842 811 Q1842 869 1800 892 Q1791 897 1796 907
          L1840 1009 Q1847 1026 1830 1026 H1812 Q1802 1026 1797 1015 L1755 916
          Q1751 906 1742 906 M1705 1025 Q1711 1022 1711 1012 V906
          M1711 869 V771 Q1711 756 1726 756 H1748 C1783 756 1800 776 1800 811
          Q1800 866 1742 869
        " />
      </g>

      <!-- Narrower tubes keep the barbs distinct from the lettering at stage size. -->
      <g :id="id + '-plumes'">
        <path stroke="var(--gold)" d="M1553 1248 Q1574 1240 1577 1215 M1550 1275 Q1564 1284 1566 1308" />
        <path stroke="var(--periwinkle)" d="M1571 1250 Q1605 1239 1611 1201 M1566 1276 Q1583 1291 1586 1320" />
        <path stroke="var(--aqua)" d="
          M1588 1254 C1620 1246 1629 1203 1671 1187 Q1652 1209 1648 1235
          Q1695 1172 1770 1173
          M1597 1279 C1632 1298 1630 1345 1703 1352
        " />
        <path stroke="var(--periwinkle)" d="
          M1770 1173 C1739 1195 1746 1220 1719 1250
          M1649 1286 C1680 1301 1710 1382 1805 1344 Q1765 1331 1743 1293
        " />
        <path stroke="var(--lilac)" d="
          M1722 1253 C1759 1237 1753 1178 1846 1155 Q1823 1184 1821 1220
          Q1832 1185 1863 1161 Q1891 1139 1900 1117
          M1731 1284 C1786 1303 1825 1369 1928 1285 Q1894 1282 1867 1264
        " />
        <path stroke="var(--periwinkle)" d="
          M1881 1203 C1915 1169 1882 1122 1953 1087
          M1936 1201 Q2041 1199 2082 1106
        " />
        <path stroke="var(--aqua)" d="
          M1956 1144 C1970 1100 1946 1067 1987 1005 L1995 1047
          C2000 943 2047 983 2062 928 C2104 975 2095 1032 2051 1067
          M1936 1201 Q1989 1221 2029 1199 Q1971 1293 1851 1256
        " />
        <path stroke="var(--periwinkle)" d="M2051 1067 Q2077 1049 2096 1026 Q2094 1100 2005 1138" />
        <path stroke="var(--lilac)" d="M2005 1138 Q2056 1134 2082 1106" />

      </g>
      <g :id="id + '-wisps'">
        <path stroke="var(--aqua)" d="M2088 841 Q2083 812 2099 805 Q2118 820 2101 849" />
        <path stroke="var(--lilac)" d="M2079 869 Q2071 850 2080 831 L2088 841 M2101 849 L2113 837 Q2109 867 2083 872" />
        <path stroke="var(--gold)" d="M2060 887 Q2087 870 2099 830 M2073 876 L2067 862 M2079 878 L2092 875" />
        <path stroke="var(--periwinkle)" d="M1978 1326 Q1993 1314 2032 1321 L2020 1332 M2009 1351 L2018 1364 Q1987 1364 1973 1330" />
        <path stroke="var(--aqua)" d="M2020 1332 C2107 1308 2058 1385 2009 1351" />
        <path stroke="var(--gold)" d="M1951 1306 Q1981 1345 2037 1343 M1968 1321 L1983 1314 M1966 1326 L1972 1345" />
      </g>

      <path :id="id + '-barbs'" d="
        M1612 1309 Q1618 1337 1632 1345 M1627 1285 C1650 1298 1651 1323 1676 1334
        M1636 1259 C1665 1251 1673 1218 1704 1199 M1666 1260 C1693 1247 1696 1211 1739 1189
        M1679 1286 C1704 1297 1710 1325 1735 1337 M1692 1285 C1726 1303 1730 1343 1778 1343
        M1751 1251 C1776 1233 1770 1207 1801 1186 M1779 1245 C1798 1232 1793 1200 1821 1175
        M1759 1276 Q1808 1313 1840 1313 M1794 1268 Q1826 1283 1849 1297
        M1810 1262 Q1861 1297 1895 1293 M1843 1224 Q1850 1190 1872 1171
        M1869 1214 Q1879 1193 1886 1157 M1906 1186 Q1917 1167 1921 1127 M1926 1173 Q1936 1153 1936 1114
        M1861 1243 Q1902 1257 1937 1251 M1883 1231 Q1926 1247 1963 1236 M1899 1217 Q1965 1235 1992 1220
        M1954 1177 Q2009 1181 2040 1150 M1972 1161 Q2007 1164 2029 1147 M2015 1109 Q2059 1093 2072 1070
        M1986 1112 Q1991 1088 1980 1049 M2014 1066 Q2003 1025 2013 1000 M2027 1037 Q2017 1004 2029 984
        M2049 1047 Q2070 1036 2077 1010 M2058 1020 Q2071 1003 2073 976 M2051 1004 Q2062 986 2061 957
      " />
      <path :id="id + '-quill'" d="
        M1671 1273 Q1550 1271 1464 1241 C1451 1237 1456 1222 1469 1227 Q1565 1268 1671 1273
        C1842 1275 1999 1165 2048 1016
      " />
    </defs>

    <g class="gas">
      <g class="halo">
        <g :filter="'url(#' + id + '-bloom)'" opacity=".48">
          <use :href="tubes" stroke-width="56" />
        </g>
        <g :filter="'url(#' + id + '-glow)'" opacity=".88">
          <use :href="tubes" stroke-width="34" />
          <use :href="plumes" stroke-width="20" />
          <use :href="'#' + id + '-wisps'" stroke-width="13" />
          <use :href="'#' + id + '-quill'" stroke="var(--gold)" stroke-width="28" />
        </g>
      </g>
      <use :href="tubes" stroke-width="20" />
      <use :href="plumes" stroke-width="9" />
      <use :href="'#' + id + '-wisps'" stroke-width="6" />
      <use :href="'#' + id + '-barbs'" stroke="#8c9fff" stroke-width="6" opacity=".85" />
      <use :href="'#' + id + '-quill'" stroke="var(--gold)" stroke-width="13" />
    </g>
    <g class="core">
      <use :href="tubes" stroke-width="13" opacity=".55" />
      <use :href="tubes" stroke-width="7" />
      <use :href="plumes" stroke-width="4" />
      <use :href="'#' + id + '-wisps'" stroke-width="2.8" />
      <use :href="'#' + id + '-barbs'" stroke="#e2e4ff" stroke-width="2.6" opacity=".7" />
      <use :href="'#' + id + '-quill'" stroke="var(--gold)" stroke-width="6" />
    </g>
  </g>
</template>

<style scoped>
.gas {
  --indigo: #625ecb;
  --gold: #ffa141;
  --coral: #ff604b;
  --rose: #ff386e;
  --pink: #ff169a;
  --orchid: #eb20ef;
  --violet: #743cff;
  --cyan: #00c9ff;
  --aqua: #21eeff;
  --periwinkle: #7978ff;
  --lilac: #d044ff;
}
.core {
  --indigo: #afaaff;
  --gold: #fff3cb;
  --coral: #fff1d9;
  --rose: #ffe5e5;
  --pink: #ffeafa;
  --orchid: #ffebff;
  --violet: #e8ddff;
  --cyan: #d6fdff;
  --aqua: #d8ffff;
  --periwinkle: #e1eaff;
  --lilac: #ffe2ff;
}
</style>
