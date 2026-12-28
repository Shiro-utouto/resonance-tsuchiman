// 小窓の語り手（88×100）。大きい絵の縮小ではなく、線を減らして描き分けたもの。lamp=目標に届いた時
// 灯のゆらぎは class="fl" に CSS で付ける
export const mini = lamp => `<svg viewBox="0 0 88 100" width="88" height="100" style="overflow:visible" aria-hidden="true"><defs>
<linearGradient id="mc" x1="0" x2="1"><stop offset="0" stop-color="#3a2b2c"/><stop offset=".45" stop-color="#1d1416"/><stop offset="1" stop-color="#120c0e"/></linearGradient>
<linearGradient id="mh" x1="0" x2="1" y1="0" y2=".6"><stop offset="0" stop-color="#4a3a38"/><stop offset=".6" stop-color="#1b1315"/></linearGradient>
<radialGradient id="ml" cx="${lamp ? .95 : .62}" cy="${lamp ? .35 : .95}" r=".9"><stop offset="0" stop-color="#f0a552"/><stop offset=".45" stop-color="#8a4a25"/><stop offset="1" stop-color="#2a1b1a"/></radialGradient>
<radialGradient id="mg"><stop offset="0" stop-color="#ffb14e" stop-opacity=".75"/><stop offset=".4" stop-color="#f07f2c" stop-opacity=".28"/><stop offset="1" stop-color="#f07f2c" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="42" cy="95.500" rx="36" ry="3.500" fill="#050303" opacity=".65"/>
<g stroke="#0a0606" stroke-width="1" stroke-linejoin="round">
<path d="M9 68L20 71V95L9 91Z" fill="#6b472d"/><path d="M20 71H61V95H20Z" fill="#3f2719"/><path d="M9 68L49 66L61 71H20Z" fill="#7d5535"/>
<path d="M9 68L13.500 69.200L9 73.500ZM20 71H26L20 77ZM20 95V89L26 95ZM61 95H55L61 89Z" fill="#b98a4c" stroke="none"/>
<path d="M21 34Q12 46 14 60Q12 68 17 71L36 74L52 72L60 60Q60 44 52 34Z" fill="url(#mc)"/>
<path d="M27 63Q38 57 57 61Q63 63 62 70L64 84L58 82L53 85L47 82L41 85L35 82L29 85Q31 73 27 63Z" fill="#20171a"/>
<path d="M36 84H44L44.500 90L51 93.500Q52 96 49 96H36ZM54 83H61L61.500 88L68 91.500Q69 94 66 94H54Z" fill="#4c2c1e"/><path d="M35.500 95.400H51M53.500 93.400H68" stroke="#120b0a" stroke-width="1.700"/>
<path d="M36.500 87.500H44M54.500 86H61.200" stroke="#d9a352" stroke-width="1.300"/>
<path d="M27 34Q37 28 49 34L${lamp ? "58 50L54 48L52 54L47 50L43 56L38 51L32 55L29 50L22 52" : "61 51L55 50L51 55L46 51L41 56L36 51L30 54L27 49L20 51"}Q21 41 27 34Z" fill="url(#ml)"/>
</g>
<path d="M31 36L27 49M37 34.500L36 50M43 34.500L46 50M48 36L55 49" fill="none" stroke="#120a0a" stroke-width="1.100" opacity=".75"/>
<path d="M23 38Q16 48 17 58M33 63Q31 72 33 81M57 64Q58 73 58 80" fill="none" stroke="#8d7466" stroke-width=".9" opacity=".8"/>
<path d="M28 21L31 35Q38 38 46 35L49 21Z" fill="#a3201f" stroke="#0a0606" stroke-width="1"/><ellipse cx="38.500" cy="26.500" rx="7.800" ry="8" fill="#030202"/>
<path d="M5 25Q8 17 27 17.500Q50 16 60 22Q68 25 73 24Q68 30 56 26.500Q40 22 28 25Q18 29 12 28.500Q6 29 5 25Z" fill="url(#mh)" stroke="#0a0606" stroke-width="1"/>
<path d="M26.500 18.500Q29 10 38 5.500Q46 1.500 52 .8Q46 6 46.500 12Q47 16 50 19.500Q38 15.500 26.500 18.500Z" fill="url(#mh)" stroke="#0a0606" stroke-width="1"/><path d="M26 18.800Q27 16 28.200 14Q38 10.500 47 14L50 19.700Q38 15.300 26 18.800Z" fill="#a3201f"/>
<path d="M6.500 23.500Q12 18.600 26 18.500M30 11Q36 5.500 45 2.800" fill="none" stroke="#c9b096" stroke-width=".9" opacity=".75"/>
${lamp ? `<path d="M17 47Q15 59 24 61L38 62" fill="none" stroke="#0a0606" stroke-width="8.500" stroke-linecap="round"/><path d="M17 47Q15 59 24 61L38 62" fill="none" stroke="#2a1e20" stroke-width="6.500" stroke-linecap="round"/>
<path d="M29 63L48 60L56 63L38 66.500Z" fill="#8a2320" stroke="#0a0606" stroke-width=".9"/><path d="M29 63V66L38 69.500V66.500ZM38 66.500V69.500L56 66V63Z" fill="#e0bd84" stroke="#0a0606" stroke-width=".7"/>
<path d="M53 42Q63 50 68 44L73 31" fill="none" stroke="#0a0606" stroke-width="8.500" stroke-linecap="round" stroke-linejoin="round"/><path d="M53 42Q63 50 68 44L73 31" fill="none" stroke="#4a2c20" stroke-width="6.300" stroke-linecap="round" stroke-linejoin="round"/>
<circle class="fl" cx="74" cy="43" r="21" fill="url(#mg)"/><path d="M71 33A3 3.500 0 0 1 77 33" fill="none" stroke="#d9a352" stroke-width="1.300"/><path d="M69 38L74 33.500L79 38ZM69 50H79V52.500H69Z" fill="#d9a352" stroke="#0a0606" stroke-width=".7"/><path class="fl" d="M70 38.500H78V49.500H70Z" fill="#ffe2a0"/><path d="M70 38V50M74 38V50M78 38V50" stroke="#a8742f" stroke-width="1"/><path d="M70 30.500Q73 27.500 77 30L76 34H71Z" fill="#4a3431" stroke="#0a0606" stroke-width=".8"/>`
: `<path d="M17 47Q14 59 24 60L36 58" fill="none" stroke="#0a0606" stroke-width="8.500" stroke-linecap="round"/><path d="M17 47Q14 59 24 60L36 58" fill="none" stroke="#2a1e20" stroke-width="6.500" stroke-linecap="round"/>
<circle class="fl" cx="50" cy="47" r="19" fill="url(#mg)"/>
<path d="M33.500 49L51 45.500L70 48V50L51 48L34 51Z" fill="#ffe0a0"/><path d="M33.500 50.500L51 47.500V62L35 64.500ZM51 47.500L70 49.500L69 63.500L51 62Z" fill="#8a2320" stroke="#0a0606" stroke-width="1" stroke-linejoin="round"/>
<path d="M36.300 52.500L48.700 50.300V60L37.300 61.900ZM53.300 50.300L67.300 51.800L66.700 61.300L53.300 60.100Z" fill="none" stroke="#dba951" stroke-width=".9"/><path d="M42.700 53.200L45 56L42.900 59L40.600 56.400ZM60.200 53L62.500 56.200L60 59.200L57.700 55.900Z" fill="#dba951"/>
<path d="M31.500 56.500H38M32 59.500H38M66 55.500H71.500M65.500 58.500H71" stroke="#0a0606" stroke-width="3.300" stroke-linecap="round"/><path d="M31.500 56.500H38M32 59.500H38M66 55.500H71.500M65.500 58.500H71" stroke="#5a4240" stroke-width="2" stroke-linecap="round"/>`}</svg>`;
