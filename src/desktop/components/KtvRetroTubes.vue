<script setup lang="ts">
import { useId } from 'vue';

const id = useId();
const frame = '#' + id + '-frame';
const letters = '#' + id + '-letters';
const feather = '#' + id + '-feather';
</script>

<template>
  <g>
    <defs>
      <filter :id="id + '-bloom'" x="-10%" y="-40%" width="120%" height="180%" color-interpolation-filters="sRGB">
        <feGaussianBlur stdDeviation="42" />
      </filter>
      <filter :id="id + '-glow'" x="-10%" y="-20%" width="120%" height="140%" color-interpolation-filters="sRGB">
        <feGaussianBlur stdDeviation="14" />
      </filter>
      <g :id="id + '-frame'">
        <path stroke="var(--indigo)" d="
          M1722 1024 H433 A110 110 0 0 1 323 914 V598 A110 110 0 0 1 433 488
          H2254 A110 110 0 0 1 2364 598 V701
        " />
        <path stroke="var(--gold)" d="
          M1683 971 H440 A65 65 0 0 1 375 906 V606 A65 65 0 0 1 440 541
          H2247 A65 65 0 0 1 2312 606 V747
        " />
      </g>

      <!-- Reuse the same bends in both words, including the open tube ends. -->
      <path :id="id + '-e'" d="
        M599 748 V685 Q599 676 608 676 H687 Q696 676 696 685 V690 Q696 699 687 699
        H635 Q626 699 626 708 V738 Q626 747 635 747 H675 Q684 747 684 756
        V759 Q684 768 675 768 H635 Q626 768 626 777 V806 Q626 815 635 815
        H687 Q696 815 696 824 V829 Q696 838 687 838 H608 Q599 838 599 829 V767
      " />
      <path :id="id + '-t'" d="
        M890 699 H855 Q846 699 846 690 V685 Q846 676 855 676 H953 Q962 676 962 685
        V690 Q962 699 953 699 H918
        M891 715 V831 Q891 837 895 838 M918 715 V831 Q918 837 914 838
      " />
      <g :id="id + '-letters'">
        <!-- FEATHER -->
        <path stroke="var(--ink, #ffb444)" d="
          M477 838 Q473 837 473 831 V685 Q473 676 482 676 H562 Q571 676 571 685
          V690 Q571 699 562 699 H509 Q500 699 500 708 V738 Q500 747 509 747
          H550 Q559 747 559 756 V759 Q559 768 550 768 H509 Q500 768 500 777
          V831 Q500 837 496 838
        " />
        <use :href="'#' + id + '-e'" stroke="var(--ink, #ff9636)" />
        <path stroke="var(--ink, #ff7742)" d="
          M722 838 Q718 836 721 828 L767 683 Q769 676 777 676 H791 Q799 676 801 683
          L848 828 Q851 838 842 838 H830 Q824 838 822 832 L813 807 Q811 801 805 801 H776
          M755 800 L745 831 Q743 838 738 838
          M762 782 L781 722 Q784 715 787 722 L805 774 Q807 781 801 781 H779
        " />
        <use :href="'#' + id + '-t'" stroke="var(--ink, #ff5251)" />
        <path stroke="var(--ink, #ff416e)" d="
          M988 685 Q988 676 997 676 H1006 Q1015 676 1015 685 V737 Q1015 746 1024 746
          H1064 Q1073 746 1073 737 V685 Q1073 676 1082 676 H1091 Q1100 676 1100 685
          V829 Q1100 838 1091 838 H1082 Q1073 838 1073 829 V777 Q1073 768 1064 768
          H1024 Q1015 768 1015 777 V829 Q1015 838 1006 838 H997 Q988 838 988 829 Z
        " />
        <use :href="'#' + id + '-e'" x="538" stroke="var(--ink, #ff288b)" />
        <path stroke="var(--ink, #ff2080)" d="
          M1268 838 Q1264 837 1264 831 V685 Q1264 676 1273 676 H1316
          C1353 676 1376 696 1376 728 Q1376 758 1348 769 Q1342 772 1346 779
          L1374 829 Q1379 838 1370 838 H1356 Q1350 838 1347 832 L1319 781 Q1317 776 1310 776
          M1287 838 Q1291 837 1291 831 V777 M1291 757 V708 Q1291 699 1300 699 H1315
          Q1349 699 1349 728 Q1349 756 1311 757
        " />

        <!-- STUDIO -->
        <path stroke="var(--ink, #ff199b)" d="
          M1554 718 Q1563 717 1560 708 C1555 687 1533 674 1507 674
          C1476 674 1456 693 1456 720 C1456 751 1481 758 1507 766
          C1527 772 1538 778 1538 794 C1538 809 1525 816 1509 816
          Q1487 816 1479 799 Q1477 792 1471 793 L1460 794 Q1451 795 1454 804
          C1460 827 1483 840 1509 840 C1540 840 1565 824 1565 793
          C1565 761 1543 752 1516 744 C1495 738 1482 735 1482 719
          C1482 705 1494 699 1507 699 Q1527 699 1534 713 Q1536 720 1542 719 Z
        " />
        <use :href="'#' + id + '-t'" x="736" stroke="var(--ink, #f326de)" />
        <path stroke="var(--ink, #cb3eff)" d="
          M1719 685 Q1719 676 1728 676 H1737 Q1746 676 1746 685 V780
          C1746 803 1757 814 1777 814 C1797 814 1809 803 1809 780 V685
          Q1809 676 1818 676 H1826 Q1835 676 1835 685 V781
          C1835 817 1812 840 1777 840 C1742 840 1719 817 1719 781 Z
        " />
        <path stroke="var(--ink, #965aff)" d="
          M1873 838 Q1869 837 1869 831 V685 Q1869 676 1878 676 H1916
          C1963 676 1991 709 1991 757 C1991 805 1963 838 1916 838 H1892
          M1896 813 V708 Q1896 699 1905 699 H1916 C1947 699 1964 721 1964 757
          C1964 791 1947 813 1914 813
        " />
        <path stroke="var(--ink, #528cff)" d="
          M2025 838 Q2021 837 2021 831 V685 Q2021 676 2030 676 H2038
          Q2047 676 2047 685 V831 Q2047 837 2043 838
        " />
        <path stroke="var(--ink, #0cd6ff)" d="
          M2137 839 C2101 834 2077 804 2077 757 C2077 707 2106 674 2146 674
          C2186 674 2216 707 2216 757 C2216 804 2192 834 2155 839
          M2137 814 C2116 808 2104 788 2104 757 C2104 722 2120 699 2146 699
          C2172 699 2189 722 2189 757 C2189 788 2176 808 2155 814
        " />
      </g>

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
        M1674 1268 Q1555 1269 1460 1224 C1446 1218 1453 1202 1466 1209 Q1563 1255 1674 1268
        C1842 1275 1999 1165 2048 1016
      " />
      <g :id="id + '-feather'" transform="translate(181 -236) scale(1.086 1.014)">
        <use :href="'#' + id + '-plumes'" />
        <use :href="'#' + id + '-wisps'" stroke-width="var(--wisp-width)" />
        <use :href="'#' + id + '-barbs'" stroke="var(--barbs)" stroke-width="var(--barb-width)" opacity=".8" />
        <use :href="'#' + id + '-quill'" stroke="var(--gold)" stroke-width="var(--quill-width)" />
      </g>
    </defs>

    <g class="gas">
      <g class="halo">
        <g :filter="'url(#' + id + '-bloom)'" opacity=".42">
          <use :href="frame" stroke-width="60" />
          <use :href="letters" stroke-width="39" />
        </g>
        <g :filter="'url(#' + id + '-glow)'" opacity=".78">
          <use :href="frame" stroke-width="36" />
          <use :href="letters" stroke-width="22" />
          <use :href="feather" stroke-width="19" />
        </g>
      </g>
      <use :href="frame" stroke-width="22" />
      <use :href="letters" stroke-width="13" />
      <use :href="feather" stroke-width="9" />
    </g>
    <g class="core">
      <g opacity=".48">
        <use :href="frame" stroke-width="14" />
        <use :href="letters" stroke-width="8" />
      </g>
      <use :href="frame" stroke-width="8" />
      <use :href="letters" stroke-width="4.5" />
      <use :href="feather" stroke-width="4" />
    </g>
  </g>
</template>

<style scoped>
.gas {
  --indigo: #615bc4;
  --gold: #ff9f39;
  --aqua: #20edff;
  --periwinkle: #7978ff;
  --lilac: #d044ff;
  --barbs: #8c9fff;
  --wisp-width: 6;
  --barb-width: 6;
  --quill-width: 13;
}
.halo {
  --wisp-width: 12;
  --quill-width: 28;
}
.core {
  --ink: #fff8f7;
  --indigo: #aaa7ec;
  --gold: #fff3cb;
  --aqua: #d8ffff;
  --periwinkle: #e1eaff;
  --lilac: #ffe2ff;
  --barbs: #e2e4ff;
  --wisp-width: 2.8;
  --barb-width: 2.6;
  --quill-width: 6;
}
</style>
