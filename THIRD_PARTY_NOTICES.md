# Third-Party Open Source Notices

**Feather** is licensed under the [GNU General Public License v3.0](LICENSE). It is based on [MELUNE 2.8.5](https://github.com/HaydenXue/puretone) by Hayden Xue and contributors.

This project incorporates and builds upon the following open-source libraries, frameworks, and community resources. All rights belong to their respective authors and license holders.

---

## 1. Frontend Runtime & Tooling Dependencies

| Package | Version | License | Repository |
| --- | --- | :---: | --- |
| Vue 3 (`vue`) | `^3.5.13` | MIT | https://github.com/vuejs/core |
| Vue Router (`vue-router`) | `^4.5.0` | MIT | https://github.com/vuejs/router |
| Pinia (`pinia`) | `^3.0.2` | MIT | https://github.com/vuejs/pinia |
| pinyin-pro | `3.29.5` | MIT | https://github.com/zh-lx/pinyin-pro |
| Capacitor Core & Android (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`) | `^7.6.11` | MIT | https://github.com/ionic-team/capacitor |
| Tailwind CSS (`tailwindcss`, `@tailwindcss/vite`) | `^4.1.4` | MIT | https://github.com/tailwindlabs/tailwindcss |
| TypeScript (`typescript`) | `^5.8.3` | Apache-2.0 | https://github.com/microsoft/TypeScript |
| Vite (`vite`, `@vitejs/plugin-vue`) | `^6.3.5` | MIT | https://github.com/vitejs/vite |
| Vitest (`vitest`) | `^3.1.3` | MIT | https://github.com/vitest-dev/vitest |
| vue-tsc (`vue-tsc`) | `^2.2.10` | MIT | https://github.com/vuejs/language-tools |
| Iconify Vue (`@iconify/vue`) | `^5.0.0` | MIT | https://github.com/iconify/iconify |
| Tabler Icons (`@iconify/icons-tabler`) | `^1.2.95` | MIT | https://github.com/tabler/tabler-icons |
| Axios (`axios`) | `^1.8.4` | MIT | https://github.com/axios/axios |
| pako (`pako`) | `^2.1.0` | MIT | https://github.com/nodeca/pako |
| crypto-js (`crypto-js`) | `^4.2.0` | MIT | https://github.com/brix/crypto-js |
| node-forge (`node-forge`) | `^1.3.1` | BSD-3-Clause / GPL-2.0 | https://github.com/digitalbazaar/forge |
| node-qrcode (`qrcode`) | `^1.5.4` | MIT | https://github.com/soldair/node-qrcode |
| big-integer (`big-integer`) | `^1.6.52` | Unlicense | https://github.com/peterolson/BigInteger.js |
| buffer (`buffer`) | `^6.0.3` | MIT | https://github.com/feross/buffer |

---

## 2. Android Native & Media Dependencies

| Library / Artifact | Version | License | Repository |
| --- | --- | :---: | --- |
| AndroidX Media3 (`media3-exoplayer`, `media3-session`, `media3-datasource-okhttp`, `media3-database`) | `1.5.1` | Apache-2.0 | https://github.com/androidx/media |
| OkHttp (`com.squareup.okhttp3:okhttp`) | `4.12.0` | Apache-2.0 | https://github.com/square/okhttp |
| Kotlin & `kotlinx-coroutines-android` | `1.9.0` | Apache-2.0 | https://github.com/Kotlin/kotlinx.coroutines |
| Google Guava (`guava:33.3.1-android`) | `33.3.1` | Apache-2.0 | https://github.com/google/guava |
| AndroidX AppCompat (`androidx.appcompat:appcompat`) | `1.7.0` | Apache-2.0 | https://github.com/androidx/androidx |
| AndroidX Core KTX (`androidx.core:core-ktx`) | `1.15.0` | Apache-2.0 | https://github.com/androidx/androidx |
| AndroidX SplashScreen (`androidx.core:core-splashscreen`) | `1.0.1` | Apache-2.0 | https://github.com/androidx/androidx |
| AndroidX CoordinatorLayout (`androidx.coordinatorlayout:coordinatorlayout`) | `1.2.0` | Apache-2.0 | https://github.com/androidx/androidx |
| AndroidX Concurrent Futures (`androidx.concurrent:concurrent-futures`) | `1.2.0` | Apache-2.0 | https://github.com/androidx/androidx |
| JUnit 4 (`junit:junit`) | `4.13.2` | EPL-1.0 | https://github.com/junit-team/junit4 |

---

## 3. Music Protocol, Lyrics & Design Ecosystem

| Project | License | Role / Reference | Repository |
| --- | :---: | --- | --- |
| Fusion Pixel Font (2026.11.10) | [SIL OFL 1.1](public/fonts/fusion-pixel/OFL.txt) | iPod track titles and artists, with [upstream notices](public/fonts/fusion-pixel/LICENSES) | https://github.com/TakWolf/fusion-pixel-font |
| MakcRe/KuGouMusicApi | MIT | Client-side KuGou Concept API protocol & signing reference (`server` submodule) | https://github.com/MakcRe/KuGouMusicApi |
| linyisu/ncm-api-rs | WTFPL v2 | NetEase Cloud Music sign-in and catalog access in the desktop Rust client | https://github.com/linyisu/ncm-api-rs/tree/582f7b76b83ac8ce50e3ad760a074c16bf7a0af3 |
| LRCLIB | MIT | Community open synced-lyrics fallback database | https://github.com/tranxuanthang/lrclib |
| EchoMusic | GPL-3.0 | Design, ergonomics & engineering documentation inspiration | https://github.com/hoowhoami/EchoMusic |
| SPW-Echo | MIT | Echo Cards page turn and return motion | https://github.com/GaBoron/SPW-Echo |
| UnblockNeteaseMusic | LGPL-3.0 | Multi-source candidate scoring & fallback matching inspiration | https://github.com/UnblockNeteaseMusic/server |
| SPlayer | GPL-3.0 | Minimalist music player UX inspiration | https://github.com/imsyy/SPlayer |
| MoeKoeMusic | GPL-3.0 | Clean open-source KuGou client aesthetic inspiration | https://github.com/MoeKoeMusic/MoeKoeMusic |

### SPW-Echo

```text
MIT License

Copyright (c) 2026 GaBoron

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Android playlist index

The phone playlist index adapts the grouping and gesture behavior of [Sonify](https://github.com/XiaoZhi0729/Sonify) (`MochiIndexBar.kt`, GPL-3.0). Its Chinese spelling dictionary comes from pinyin-pro.

```
MIT License

Copyright (c) 2022-present zh-lx

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

If any copyright holder or open-source author believes an attribution or license notice is missing or inaccurate, please open an issue at https://github.com/Pankiller1/Feather/issues and we will update it promptly.
