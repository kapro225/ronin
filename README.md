# Hra — souboj s katanou

Třetí osoba, aréna, katana, vlny nepřátel. Postaveno na Three.js + Vite, běží v prohlížeči.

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
| **Esc** | odemknout ukazatel |

## Co je hotové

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
- hráč má 100 HP, blok sníží poškození na 15 %, smrt + automatický respawn
- po vyčištění arény přijde nová dvojice

**Pocit z boje (fáze 2)**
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

## Struktura

```
~/Documents/hra/
├── modely/          # assety (postavy, zbraně, animace)
├── originaly/       # stažené zipy
└── hra/
    ├── index.html   # HUD, loader, styly
    ├── src/main.js  # celá hra
    └── public/modely -> ../../modely
```

## Debug režim

`http://localhost:5173/?debug` zpřístupní `window.__hra` (scéna, hráč, nepřátelé, animace, `attack()`, `setBlock()`, `setCam()`) pro testování v konzoli nebo v Playwrightu. Bez `?debug` nejsou žádné globální hacky.

## Co zatím chybí (fáze 3–4)

- pořádná AI (obcházení, blokování, ústup, agresivita)
- vlny s obtížností, skóre, rekordy
- menu, pauza, nastavení
- různé typy nepřátel s odlišnými statistikami
