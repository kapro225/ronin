# Hra — souboj s mečem (RONIN)

Třetí osoba, aréna, dvouruční meč a luk, vlny nepřátel. Postaveno na Three.js + Vite + React, běží v prohlížeči.

## Živá verze

**https://ronin-cia.pages.dev** — zdarma na Cloudflare Pages, zdrojový kód na [GitHubu](https://github.com/kapro225/ronin).

## Spuštění

```bash
cd ~/Documents/hra/hra
npm install      # jen poprvé
npm run dev      # → http://localhost:5173
```

Produkční build: `npm run build` (výsledek v `dist/`), náhled: `npm run preview`.

Nasazení nové verze (Cloudflare Pages, zdarma):

```bash
npm run build
npx wrangler pages deploy dist --project-name ronin --branch main
```

## Ovládání

| Klávesa | Akce |
|---|---|
| **W A S D** | pohyb (relativně ke kameře) |
| **Shift** | běh |
| **Shift + Shift** | dash (po koupi v obchodě) |
| **E** | superschopnost (ohnivá koule: držet = mířit, pustit = hodit) |
| **B** | obchod (hra se pozastaví) |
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
- titulní obrazovka s kartou režimu „Přežití" a tlačítkem Hrát, podklad tvoří západ slunce
- pauza na `Esc`: Pokračovat / Restart / Nastavení / Zpět do menu
- smrt: pád postavy, pak panel „Zemřel jsi" s Zkusit znovu / Zpět do menu (bez auto-respawnu)
- HUD (zdraví, vlna, zabití, skóre, zlaťáky, ikony schopností, nápověda) se zobrazuje jen při hraní
- konec kola ukáže skóre, vlnu, počet zabití a rekord (ukládá se do localStorage)
- panel **Nastavení** jde otevřít z menu i z pauzy: hlasitost 0–100, citlivost myši 0,2–3×, tlačítka Výchozí, Hotovo a Smazat postup, `Esc` panel zavře
- nastavení se ukládá do `localStorage: ronin.settings` a aplikuje se okamžitě
- **obchod** na `B` se dá otevřít kdykoliv během hry i z pauzy; hra se u něj pozastaví, zavírá se `B`, `Esc` nebo křížkem

**Pohyb a kamera**
- rovná aréna s dlaždicovou texturou trávy a hlíny, západ slunce, teplá mlha a dlouhé stíny
- sluneční kotouč, vrstvené siluety kopců na horizontu, mraky a prach ve vzduchu
- podlaha se posouvá s hráčem a textura zůstává ukotvená ve světě, takže krajina nekončí
- roztroušené kameny jako orientační body (bez kolizí)
- les kolem hráče: borovice, zelené listnáče a podzimní stromy v teplých barvách
- kmeny stromů jsou pevné: hráč i nepřátelé se o ně zastaví a kloužou po nich
- vesnice u spawnu: čtyři hrázděné domy se sedlovými střechami, komíny a teplými okny
- kolem spawnu i dál po světě se generují další vesnice (4–6 domů) ve vzdálenosti 180–300 m
- každá vesnice má kruhový plot se dvěma průchozími brankami, studnu, starý vůz, stoh, dříví, sudy a bedny
- kamenná věž s cimbuřím a praporem, dál po světě řídké věže a rozvaliny
- domy, věže, zdi, ploty, vozy a studny mají collidery; dovnitř se nechodí, dveře jsou jen vizuální
- šípy se o kmeny a stavby zastaví a zapíchnou se do nich
- potůčky s meandry, tmavým dnem a průhlednou hladinou s odlesky západu
- dřevěné lávky přes potůčky; mimo lávku voda zpomalí hráče na 45 % a nepřítele na 72 %
- bočnice lávek mají collidery, takže se z prken nedá sejít; po celé průchozí šířce mostu se nezpomaluje
- postava se při pohybu otáčí za směrem chůze, při stání, blokování a míření za kamerou
- při brodění se na hladině dělají kroužky; stromy, kameny i potůčky se generují kolem hráče
- kamera 3. osoby s orbitou, zoomem a plynulým dojezdem
- kamera se vyhýbá nepřátelům, domům, věžím i kmenům, aby nekončila uvnitř modelu
- nepřátelé v blízkosti kamery prosvítají (nezakrývají výhled)

**Boj**
- tři typy nepřátel s odlišnými statistikami:
  - **Rogue** — rychlý, krouží, často zvedá kryt (45 %), menší poškození
  - **Barbarian** — pomalý, tluče tvrději (16), kryt jen výjimečně
  - **Archer** — drží odstup 7–14 m, na blízko couvá a nikdy neútočí melee
- nepřátelé krouží kolem hráče, útočí z dosahu, po útoku couvnou a znovu hledají příležitost
- reagují na začátek hráčova útoku: s určitou šancí zvednou kryt (`Melee_Blocking`), krytý zásah projde jen z 35 %
- zásah = kužel před postavou (dosažení 2,9 m, úhel ~72°), vyhodnocený v momentě švihu
- nepřítel po zásahu dostane knockback, přeruší útok a přehraje `Hit_A`
- při 0 HP zahraje `Death_A`, zapadne do země a zmizí
- hráč má 100 HP, blok sníží poškození na 15 %, smrt → nabídka menu

**Střelec**
- natahuje luk 0,9 s (`Ranged_Bow_Draw` → `Ranged_Bow_Aiming_Idle`), pak vypustí šíp (`Ranged_Bow_Release`)
- mezi výstřely ~2,2 s, dostřel 22 m; v pásmu 7–14 m krouží, pod 7 m couvá, nad 14 m se přibližuje
- nepřátelský šíp: 14 poškození, letí 22 m/s s balistickou korekcí na hrudník, dá se uhnout i zablokovat (blok na 15 %)
- šíp se po dopadu zapíchne do země a po 18 s zmizí

**Vlny a skóre**
- první vlna = 2 nepřátelé, každá další vlna přidá jednoho (max 5) a +10 % HP (max 2×)
- od 3. vlny je mezi nepřáteli jeden střelec, od 6. vlny dva (nahrazují poslední sloty)
- za vyčištěnou vlnu hráč dostane +10 HP (do maxima) a kraje obrazovky zezelenají
- zabití = 100 bodů a 100 zlaťáků, vyčištěná vlna = 200 bodů a 200 zlaťáků
- zlaťáky se ukládají zvlášť od skóre, takže nákup nesnižuje rekord
- mezi vlnami 2,5 s pauza, noví nepřátelé se rozmisťují do kruhu kolem hráče
- rekord se ukládá při smrti (`localStorage: ronin.best`) a ukazuje se v menu i na konci kola

**Zlaťáky, obchod a trvalý postup**
- zlaťáky se přičítají ve stejné výši jako skóre: 100 za zabití, 200 za vlnu
- obchod na `B` pozastaví hru a nabízí trvalá vylepšení s pevným ceníkem a stropem 5 úrovní:

| Vylepšení | Za úroveň | Cena |
|---|---:|---:|
| Max HP | +10 (i aktuální zdraví) | 300 |
| Poškození | +5 (meč i luk) | 400 |
| Rychlost pohybu | +2 % | 350 |
| Rychlost útoku | +8 % (švih meče) | 450 |

- zlaťáky, úrovně, koupené superschopnosti, nasazená schopnost i dash se ukládají do `localStorage: ronin.progress`
- postup přežije smrt, restart i obnovení stránky; v nastavení jde smazat tlačítkem **Smazat postup**

**Superschopnosti**
- koupíš obě, ale nasazenou máš vždy jen jednu; přepíná se v obchodě
- ovládání `E`, cooldown 60 s, odpočet je vidět v HUD
- **Ohnivá koule** — drž `E` pro míření se zaměřovačem a kamerou přes rameno, puštěním koule vystřelí; exploze o poloměru 6 m dá 120 poškození + 10 za každou úroveň damage upgradu
- **Ultra heal** — okamžitě obnoví 80 % maximálního zdraví

**Dash**
- trvalé vylepšení za 1200 zlaťáků, kupuje se jednou
- dvojklik `Shift` udělá úsek 3,8 m, cooldown 4 s a na 0,2 s dá nesmrtelnost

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

## Struktura (31 modulů)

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
        │   ├── ground.js     # tráva/hlína, posouvání podlahy
        │   ├── environment.js# slunce, mraky, prach, horizont, kameny
        │   ├── water.js      # potůčky, lávky, zpomalení ve vodě
        │   ├── trees.js      # les kolem hráče (borovice, listnáče, podzim)
        │   ├── structures.js # vesnice, dekorace, věže, rozvaliny, kolizní půdorysy
        │   ├── collision.js  # kruhy a obdélníky, průsečíky, volné místo
        │   ├── loader.js     # GLTF, animace, normalizeCharacter
        │   ├── input.js      # klávesy, myš, pointer lock
        │   ├── camera.js     # orbit kamera, kolize, otřes
        │   └── loop.js       # requestAnimationFrame + dt
        ├── entities/
        │   ├── player.js     # model, animace, pohyb, útok, luk, zdraví, dash
        │   ├── weapons.js    # meč a luk v ruce, zbraň a toulec na zádech
        │   ├── projectile.js # let šípu, zásah, zapíchnutí
        │   ├── supers.js     # ohnivá koule, ultra heal, cooldowny
        │   ├── enemy.js      # class Enemy + AI
        │   └── waves.js      # spawn, úklid, nové vlny
        ├── systems/
        │   ├── audio.js      # WebAudio synth, hlasitost, mute
        │   ├── fx.js         # jiskry, otřes, vignette, zelený záblesk
        │   ├── settings.js   # načtení/uložení nastavení (localStorage)
        │   ├── progress.js   # zlaťáky, vylepšení, superschopnosti (localStorage)
        │   └── combat.js     # zásah mečem (kužel)
        └── ui/
            ├── App.jsx       # HUD, loader, menu, pauza, smrt
            ├── Shop.jsx      # stálý obchod
            ├── store.js      # globální UI store
            ├── bridge.js     # propojení React ↔ hra
            ├── mount.jsx     # mount Reactu
            └── ui.css
```

Sdílený stav hry drží objekt `g` v `game.js` (hráč, kamera, vstup, nepřátelé,
waves, stav obrazovky). Moduly dostávají `g` parametrem — žádné cirkulární importy.

## Debug režim

`http://localhost:5173/?debug` zpřístupní `window.__hra` (scéna, hráč, nepřátelé,
animace, `attack()`, `setBlock()`, `setCam()`, `hurt()`, `killAll()`, `spawnArcher()`,
`setWave(n)`, `store`, `resolveSolids()`, `isFree()`, `worldHit()`, `env` s vodou, lesem
a stavbami, dále `progress`, `addGold()`, `buyUpgrade()`, `buySuper()`, `buyDash()`,
`equipSuper()`, `openShop()`, `closeShop()`, `superDown()`, `superUp()`, `dash()`)
pro testování v konzoli nebo v Playwrightu. Bez `?debug`
nejsou žádné globální hacky.

## Co zatím chybí (fáze 4)

- boss jako další typ nepřítele
- animace nohou při natahování luku (stačí maska kostí)
- zvuky pro různé typy útoků a dopadů
