# Hra — souboj s mečem (RONIN)

Třetí osoba, aréna, dvouruční meč a luk, vlny nepřátel. Postaveno na Three.js + Vite + React, běží v prohlížeči.

## Spuštění

```bash
cd ~/Documents/hra/hra
npm install      # jen poprvé
npm run dev      # → http://localhost:5173
```

Produkční build: `npm run build` (výsledek v `dist/`), náhled: `npm run preview`.

## Ovládání

| Klávesa | Akce |
|---|---|
| **W A S D** | pohyb (relativně ke kameře) |
| **Shift** | běh |
| **Space** | skok |
| **LMB** | meč: útok (klikni v rytmu = kombo, 4 různé seky) / luk: držet = natahovat, pustit = výstřel |
| **RMB** | meč: blok (držet) / luk: míření se zaměřovačem |
| **1 / 2** | meč / luk |
| **Q** nebo **kolečko** | přepnout zbraň |
| **6 / 7** | oddálit / přiblížit kameru |
| **myš** | otáčení kamery (po kliknutí do plátna se zamkne ukazatel) |
| **M** | ztlumit / zapnut zvuk |
| **Esc** | pauza / pokračovat |
| **Enter** | v menu spustí hru |

## Co je hotové

**Herní shell (React)**
- titulní obrazovka s kartou režimu „Přežití" a tlačítkem Hrát
- pauza na `Esc`: Pokračovat / Restart / Zpět do menu
- smrt: pád postavy, pak panel „Zemřel jsi" s Zkusit znovu / Zpět do menu (bez auto-respawnu)
- HUD (zdraví, vlna, zabití, skóre, nápověda) se zobrazuje jen při hraní
- konec kola ukáže skóre, vlnu, počet zabití a rekord (ukládá se do localStorage)

**Pohyb a kamera**
- rovná aréna 400 × 400 m s gridem, mlha, gradientová obloha, stíny
- kamera 3. osoby s orbitou, zoomem a plynulým dojezdem
- kamera se vyhýbá nepřátelům, aby nekončila uvnitř modelu
- nepřátelé v blízkosti kamery prosvítají (nezakrývají výhled)

**Boj**
- dva typy nepřátel s odlišnými statistikami:
  - **Rogue** — rychlý, krouží, často zvedá kryt (45 %), menší poškození
  - **Barbarian** — pomalý, tluče tvrději (16), kryt jen výjimečně
- nepřátelé krouží kolem hráče, útočí z dosahu, po útoku couvnou a znovu hledají příležitost
- reagují na začátek hráčova útoku: s určitou šancí zvednou kryt (`Melee_Blocking`), krytý zásah projde jen z 35 %
- zásah = kužel před postavou (dosažení 2,9 m, úhel ~72°), vyhodnocený v momentě švihu
- nepřítel po zásahu dostane knockback, přeruší útok a přehraje `Hit_A`
- při 0 HP zahraje `Death_A`, zapadne do země a zmizí
- hráč má 100 HP, blok sníží poškození na 15 %, smrt → nabídka menu

**Vlny a skóre**
- první vlna = 2 nepřátelé, každá další vlna přidá jednoho (max 5) a +10 % HP (max 2×)
- zabití = 100 bodů, vyčištěná vlna = 200 bodů
- mezi vlnami 2,5 s pauza, noví nepřátelé se rozmisťují do kruhu kolem hráče
- rekord se ukládá při smrti (`localStorage: ronin.best`) a ukazuje se v menu i na konci kola

**Luk a šípy**
- přepínání meč / luk klávesami `1` `2`, přes `Q` i kolečkem; neaktivní zbraň visí na zádech
- držení LMB luk natahuje (`Ranged_Bow_Draw`), po 0,55 s přejde do plného natažení
- puštění vystřelí šíp (45 poškození, mírný balistický pokles) a přehraje `Ranged_Bow_Release`
- kamera se při míření přesune za rameno, zaměřovač je uprostřed obrazovky
- RMB přiblíží zorné pole na 32° a zobrazí zaměřovač
- šípů je max 10, každých 10 s přibude jeden (počítadlo v HUD)
- šíp se zapíchne do země a po 18 s zmizí; zásah nepřítele = jiskry + zvuk
- při natahování se pohyb zpomalí na polovinu

**Pocit z boje**
- hitstop (55 ms zpomalení při zásahu)
- otřes kamery (trauma systém)
- jiskry v místě zásahu (částicový buffer)
- záblesk nepřítele při zásahu
- procedurální zvuky přes WebAudio: švih, zásah, zranění, blok, smrt, kroky, natažení a výstřel z luku, zásah šípu (nic se nestahuje)
- nepřítelův švih je slyšet se stereo panoramou podle polohy vůči kameře
- master gain + kompresor, klávesa `M` na ztlumení
- červený vignette při zranění, overlay při smrti

## Assety

Vše CC0, leží v `~/Documents/hra/modely/` a do hry jsou napojené symlinkem `public/modely`.

| Asset | Zdroj | Licence |
|---|---|---|
| Knight, Rogue, Barbarian | [KayKit Adventurers](https://kaylousberg.itch.io/kaykit-adventurers) | CC0 |
| 77 animací (boj, pohyb, smrt, luk) | [KayKit Character Animations](https://kaylousberg.itch.io/kaykit-character-animations) | CC0 |
| Meč hráče (dvouruční) | KayKit Adventurers | CC0 |
| Meč nepřátel (jednoruční) | KayKit Adventurers | CC0 |
| Luk, toulec, šíp | KayKit Adventurers | CC0 |

## Struktura (22 modulů)

```
~/Documents/hra/
├── modely/                # assety (postavy, zbraně, animace)
├── originaly/             # stažené zipy
└── hra/
    ├── index.html         # jen #ui + script
    ├── public/modely -> ../../modely
    └── src/
        ├── main.js        # start: mount UI + bootGame
        ├── game.js        # orchestrátor, sdílený stav, obrazovky, smyčka
        ├── config.js      # konstanty, cesty, balance
        ├── core/
        │   ├── renderer.js   # WebGL, scéna, obloha, mlha, resize
        │   ├── lights.js     # prostředí, slunce, rim
        │   ├── ground.js     # grid podlaha
        │   ├── loader.js     # GLTF, animace, normalizeCharacter
        │   ├── input.js      # klávesy, myš, pointer lock
        │   ├── camera.js     # orbit kamera, kolize, otřes
        │   └── loop.js       # requestAnimationFrame + dt
        ├── entities/
        │   ├── player.js     # model, animace, pohyb, útok, luk, zdraví
        │   ├── weapons.js    # meč a luk v ruce, zbraň a toulec na zádech
        │   ├── projectile.js # let šípu, zásah, zapíchnutí
        │   ├── enemy.js      # class Enemy + AI
        │   └── waves.js      # spawn, úklid, nové vlny
        ├── systems/
        │   ├── audio.js      # WebAudio synth
        │   ├── fx.js         # jiskry, otřes, vignette
        │   └── combat.js     # zásah mečem (kužel)
        └── ui/
            ├── App.jsx       # HUD, loader, menu, pauza, smrt
            ├── store.js      # globální UI store
            ├── bridge.js     # propojení React ↔ hra
            ├── mount.jsx     # mount Reactu
            └── ui.css
```

Sdílený stav hry drží objekt `g` v `game.js` (hráč, kamera, vstup, nepřátelé,
waves, stav obrazovky). Moduly dostávají `g` parametrem — žádné cirkulární importy.

## Debug režim

`http://localhost:5173/?debug` zpřístupní `window.__hra` (scéna, hráč, nepřátelé,
animace, `attack()`, `setBlock()`, `setCam()`, `hurt()`, `killAll()`, `store`) pro
testování v konzoli nebo v Playwrightu. Bez `?debug` nejsou žádné globální hacky.

## Co zatím chybí (fáze 4)

- nastavení (hlasitost, citlivost)
- další typy nepřátel (střelec, boss)
- animace nohou při natahování luku (stačí maska kostí)
- zvuky pro různé typy útoků a dopadů
