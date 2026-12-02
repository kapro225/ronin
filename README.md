# Hra — souboj s mečem (RONIN)

Třetí osoba, aréna, dvouruční meč, vlny nepřátel. Postaveno na Three.js + Vite + React, běží v prohlížeči.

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
| **LMB** | útok (klikni v rytmu = kombo, 4 různé seky) |
| **RMB** | blok (držet) |
| **myš** | otáčení kamery (po kliknutí do plátna se zamkne ukazatel) |
| **M** | ztlumit / zapnout zvuk |
| **kolečko** | zoom |
| **Esc** | pauza / pokračovat |
| **Enter** | v menu spustí hru |

## Co je hotové

**Herní shell (React)**
- titulní obrazovka s kartou režimu „Přežití" a tlačítkem Hrát
- pauza na `Esc`: Pokračovat / Restart / Zpět do menu
- smrt: pád postavy, pak panel „Zemřel jsi" s Zkusit znovu / Zpět do menu (bez auto-respawnu)
- HUD (zdraví, nápověda, fps) se zobrazuje jen při hraní

**Pohyb a kamera**
- rovná aréna 400 × 400 m s gridem, mlha, gradientová obloha, stíny
- kamera 3. osoby s orbitou, zoomem a plynulým dojezdem
- kamera se vyhýbá nepřátelům, aby nekončila uvnitř modelu
- nepřátelé v blízkosti kamery prosvítají (nezakrývají výhled)

**Boj**
- 2 nepřátelé (Rogue, Barbarian) s health barem nad hlavou
- zásah = kužel před postavou (dosažení 2,9 m, úhel ~72°), vyhodnocený v momentě švihu
- nepřítel po zásahu dostane knockback, přeruší útok a přehraje `Hit_A`
- při 0 HP zahraje `Death_A`, zapadne do země a zmizí
- hráč má 100 HP, blok sníží poškození na 15 %, smrt → nabídka menu
- po vyčištění arény přijde nová dvojice

**Pocit z boje**
- hitstop (55 ms zpomalení při zásahu)
- otřes kamery (trauma systém)
- jiskry v místě zásahu (částicový buffer)
- záblesk nepřítele při zásahu
- procedurální zvuky přes WebAudio: švih, zásah, zranění, blok, smrt, kroky (nic se nestahuje)
- master gain + kompresor, klávesa `M` na ztlumení
- červený vignette při zranění, overlay při smrti

## Assety

Vše CC0, leží v `~/Documents/hra/modely/` a do hry jsou napojené symlinkem `public/modely`.

| Asset | Zdroj | Licence |
|---|---|---|
| Knight, Rogue, Barbarian | [KayKit Adventurers](https://kaylousberg.itch.io/kaykit-adventurers) | CC0 |
| 58 animací (boj, pohyb, smrt) | [KayKit Character Animations](https://kaylousberg.itch.io/kaykit-character-animations) | CC0 |
| Meč hráče (dvouruční) | KayKit Adventurers | CC0 |
| Meč nepřátel (jednoruční) | KayKit Adventurers | CC0 |

## Struktura (20 modulů)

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
        │   ├── player.js     # model, animace, pohyb, útok, zdraví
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

## Co zatím chybí (fáze 3–4)

- luk, šípy (max 10, +1 / 10 s) a přepínání zbraní `1` / `2` / `Q` / kolečko
- zoom kamery přesunout na `6` / `7` (kolečko bude přepínat zbraně)
- pořádná AI (obcházení, blokování, ústup, agresivita)
- vlny s obtížností, skóre, rekordy
- nastavení (hlasitost, citlivost)
- různé typy nepřátel s odlišnými statistikami
