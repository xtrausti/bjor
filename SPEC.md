# 🎄 Jólabjórsmakkið – verklýsing

Lítill vefleikur fyrir innanhúss bjórsmakk í deild. Allir smakka nokkra bjóra (sjálfgefið 5), gefa þeim stjörnur í nokkrum flokkum, svara spurningum um bjórana og keppa um titla. Niðurstöður birtast á sjónvarpi og stjórnandi stýrir öllu úr tölvu.

> **Til agentsins:** Lestu alla skrána áður en þú byrjar. Byggðu í þeirri röð sem kemur fram í kafla 12. Allur texti sem notendur sjá á að vera á **íslensku**. Kóði, breytuheiti, gagnagrunnur og athugasemdir mega vera á ensku. Spyrðu ef eitthvað stangast á. Annars skaltu velja einföldustu lausnina sem virkar.

---

## 1. Yfirlit

Þrír skjáir:

| Skjár | Slóð | Tæki | Hlutverk |
|---|---|---|---|
| Þátttakendur | `/` (`index.html`) | Símar | Skrá sig inn, gefa einkunnir, svara spurningum |
| Sjónvarp | `/tv.html` | Innbyggður vafri í gömlu sjónvarpi | Sýnir það sem stjórnandi velur: QR kóða, stöðu atkvæða, niðurstöður |
| Stjórnandi | `/admin.html` | PC | Setur upp bjóra og spurningar, opnar og lokar, velur hvað sjónvarpið sýnir, hreinsar, flytur út |

Einn viðburður er virkur í einu. Engir notendaaðgangar. Þátttakendur skrá nafnið sitt, og **nöfnin birtast á sjónvarpinu** (hverjir eru mættir, hverjir hafa gefið einkunn, sigurvegarar).

**Þetta er ekki blindsmakk.** Fólk sér bjórana, svo heiti, brugghús og stíll sjást alltaf í símum og á sjónvarpi.

---

## 2. Tækni

Síðan er **eingöngu kyrrstæðar skrár á GitHub Pages**. Það er enginn þjónn. Öll gögn og allar reglur eru í **Supabase**.

- **Vite + TypeScript**, multi-page build með þremur síðum: `index.html` (sími), `admin.html` (stjórnandi), `tv.html` (sjónvarp).
  - Sími og admin: **Preact** eða React (lítið bundle) + `@supabase/supabase-js`.
  - Sjónvarp: ekki bundle-að. Sjá 2.1.
- **Hýsing: GitHub Pages**, deploy með GitHub Actions (`.github/workflows/deploy.yml`) á hverju push á `main`.
  - Vite `base` = `/<repo-nafn>/` (lesið úr umhverfisbreytu svo það virki líka með custom domain).
  - Engin client-side routing með slóðum. Hver skjár er sín HTML-skrá, svo GitHub Pages skili aldrei 404. Undirsíður innan skjás nota `#hash`.
- **Supabase** (Postgres, frítt):
  - Vafrinn talar beint við Supabase með **anon-lyklinum**. Hann er opinber og má vera í kóðanum, en þá verður öryggið að vera í gagnagrunninum sjálfum (kafli 8.1):
    - **RLS kveikt á öllum töflum og ENGAR policies.** Anon getur hvorki lesið né skrifað töflur beint.
    - Allt fer í gegnum **Postgres föll (RPC)** sem eru `security definer` og `grant execute ... to anon`. Föllin athuga token þátttakanda eða admin-lykilorð sjálf.
  - `SUPABASE_SERVICE_ROLE_KEY` er **aldrei** notaður í framenda og fer aldrei í repo.
- **Rauntími = polling** á RPC föll. Sími spyr á 3 sek fresti, sjónvarp á 2 sek fresti og admin á 2 sek fresti. Ekki nota Supabase Realtime/websockets, því gamli sjónvarpsvafrinn ræður líklega ekki við það.
- Stílar: Tailwind CSS (sími/admin). Handskrifað CSS fyrir `tv.html`.
- **QR kóði:** búinn til við build (`scripts/make-qr.mjs` með `qrcode` pakkanum) sem `public/qr.svg` út frá `PUBLIC_BASE_URL`. Þá þarf sjónvarpið ekkert JS fyrir QR.
- **Stillingar:** build-skrefið býr til `public/config.js`:
  ```js
  window.APP_CONFIG = { supabaseUrl: "...", supabaseAnonKey: "..." };
  ```
  Bæði Vite-síðurnar og `tv.html` lesa hana. Gildin koma úr **GitHub Actions variables** (Settings → Secrets and variables → Actions → Variables):
  ```
  SUPABASE_URL=
  SUPABASE_ANON_KEY=
  PUBLIC_BASE_URL=      # t.d. https://<notandi>.github.io/<repo>/
  ```
  Fyrir staðbundna þróun: `.env.local` (fylgir `.env.example`, `.env.local` í `.gitignore`).
- **Admin-lykilorð** er ekki í kóðanum. Það er sett einu sinni í SQL Editor í Supabase með `select admin_set_password('...');` og geymt sem bcrypt-hash (sjá 8.1).
- **Athugið:** á fríum GitHub aðgangi þarf repo-ið að vera **public** til að nota GitHub Pages. Það er í lagi því engin leyndarmál eru í kóðanum. Bjórar, spurningar, rétt svör og einkunnir eru eingöngu í Supabase.

### 2.1 Sjónvarpsskjárinn verður að virka í gömlum vafra
Gamlir sjónvarpsvafrar styðja oft ekki nútíma JavaScript. Þess vegna:
- `/tv` er **sjálfstæð, kyrrstæð HTML-síða** (`public/tv.html` + rewrite frá `/tv`), ekki React.
- JavaScript skrifað í **ES5**: `var`, `function`, `XMLHttpRequest`. Engin arrow functions, `fetch`, `const/let`, template strings, `Promise` eða CSS grid. Nota flexbox með `-webkit-` forskeytum, eða töflur/inline-block.
- `public/tv.html` + `public/tv.js` + `public/tv.css` eru handskrifaðar og afritaðar óbreyttar í build. Þær eru ekki keyrðar í gegnum Vite/Babel.
- `tv.js` kallar á Supabase REST beint með `XMLHttpRequest`: `POST {supabaseUrl}/rest/v1/rpc/tv_get_display` með hausunum `apikey` og `Authorization: Bearer <anonKey>` og `Content-Type: application/json`. Ekkert supabase-js.
- Ef JS hrynur eða XHR mistekst endurtekið: skilaboðin „Næ ekki sambandi“ og síðan endurhlaðin með `location.reload()` eftir 30 sek. `<meta http-equiv="refresh" content="300">` er öryggisnet.
- **Plan B** (fer í README): ef sjónvarpsvafrinn ræður ekki við síðuna (t.d. of gamalt HTTPS/TLS), tengja fartölvu eða Chromecast við sjónvarpið og opna `tv.html` þar.
- Hannað fyrir **1280×720** og skalast upp. Allur texti stór, minnsta letur 28px.
- Snjókoma er valkvæð: `tv.html?snow=0` slekkur á henni. Hún notar einfaldar CSS-hreyfingar, mest 20 snjókorn.

---

## 3. Útlit – jólalegt og kósý

Stemningin á að minna á hlýja stofu á aðventunni: kertaljós, greni, ullarpeysa, heitt súkkulaði.

- **Litir**
  - Bakgrunnur: dökkgrænn greni `#14261c` → `#1d3a2a` (mildur halli)
  - Aðallitur: jólarauður `#b3262e`
  - Áherslur: kertagull `#e8b04b`, mjúkt gull `#f3d48a`
  - Texti: rjómahvítur `#fbf3e4`
  - Kort/spjöld: `#fbf3e4` með dökkum texta `#2b1d14`, eða hálfgagnsæ dökk spjöld með gylltri línu
- **Letur**
  - Fyrirsagnir: `"Mountains of Christmas"` eða `"Playfair Display"` (Google Fonts, styður íslenska stafi; prófaðu þ, ð, æ, ö).
  - Meginmál: `"Nunito"`.
  - Á sjónvarpinu: system-font varaleið ef vefletur hleðst ekki.
- **Smáatriði**
  - Stjörnur í einkunnagjöf eru litlar **gylltar jólastjörnur** (SVG), stórar og auðvelt að ýta á (minnst 44px).
  - Fínleg snjókoma í bakgrunni (CSS, virðir `prefers-reduced-motion`).
  - Ljósasería (litlir lituðir hringir sem glóa hægt) efst á TV og admin.
  - Prjónamynstur (norrænt peysumynstur) sem þunnur borði, gert í SVG/CSS, engar myndir.
  - Hnappar ávalir og hlýir. Smá „glóð“ (box-shadow í gulli) á virkum hnapp.
  - Lítil hreyfing (confetti/snjór) þegar sigurvegari er afhjúpaður á TV.
- **Jólasveinarnir sem avatarar.** Þegar þátttakandi skráir sig velur hann einn af 13 jólasveinunum sem merki (einföld emoji-/SVG-tákn, ekki myndir af neinu vörumerki): Stekkjastaur, Giljagaur, Stúfur, Þvörusleikir, Pottasleikir, Askasleikir, Hurðaskellir, Skyrgámur, Bjúgnakrækir, Gluggagægir, Gáttaþefur, Ketkrókur, Kertasníkir. Fleiri en einn mega velja sama svein.

---

## 4. Leikreglur og flæði

### 4.1 Fasar viðburðarins (`event.phase`)
1. `lobby`: fólk skráir sig inn. TV sýnir QR kóða og hverjir eru mættir.
2. `tasting`: stjórnandi velur **virkan bjór** (`event.active_beer_id`). Símar sýna þann bjór. Stjórnandi getur opnað og lokað fyrir einkunnir á hverjum bjór.
3. `results`: TV sýnir það sem stjórnandi velur, eitt skref í einu.

Stjórnandi getur farið fram og til baka á milli fasa.

### 4.2 Ekki blindsmakk
Bjórarnir eru sýndir með **númeri og heiti** alls staðar frá upphafi, t.d. „3 · Jólabjór X“, ásamt brugghúsi, stíl, % og mynd ef hún er til. Það er ekkert „afhjúpa“ skref fyrir bjórana sjálfa. Það eina sem er haldið leyndu þar til stjórnandi ákveður eru **niðurstöðurnar** (meðaltöl, röðun, titlar).

### 4.3 Einkunnir (á hvern bjór)
Stjörnur 1–5 í eftirfarandi flokkum. Stjórnandi getur kveikt og slökkt á flokkum og breytt heitum þeirra. Sjálfgefið:

| Lykill | Heiti | Lýsing í appinu |
|---|---|---|
| `look` | 👀 Útlit | Litur, froða, tærleiki |
| `aroma` | 👃 Lykt | Hvað finnurðu í nefinu? |
| `taste` | 👅 Bragð | Hvernig bragðast hann? |
| `finish` | ✨ Eftirbragð | Hvað situr eftir? |
| `christmas` | 🎄 Jólaandi | Hversu jólalegur er hann? |
| `overall` | ⭐ Heildareinkunn | Myndirðu kaupa hann aftur? |

Að auki:
- **Bragðmerki (tags).** Valfrjáls hnappar sem hægt er að velja fleiri en einn af: Karamella, Súkkulaði, Kaffi, Jólakrydd, Kanill, Negull, Appelsína, Ber, Humlar, Beiskur, Sætur, Malt, Brauð, Reykur, Lakkrís, Vanilla. Stjórnandi getur breytt listanum.
- **Athugasemd:** valfrjálst frjálst textasvæði, mest 140 stafir („Ein setning um bjórinn“).
- Hægt er að breyta einkunn þar til bjórnum er lokað. Vistast sjálfkrafa (debounce 500ms) og sýnir „Vistað ✓“.

**Útreikningur á einkunn bjórs:**
- `overall_avg` = meðaltal heildareinkunna.
- `category_avg[x]` = meðaltal hvers flokks.
- `score` = meðaltal allra virkra flokka. Þetta er aðalröðunin. Ef jafnt er ræður `overall_avg`.
- `controversy` = staðalfrávik heildareinkunna (fyrir „Umdeildasti bjórinn“).

### 4.4 Spurningar
Hver bjór getur haft 0–N spurningar. Stjórnandi slær þær inn í admin. Þrjár tegundir:

1. **Fjölval** (`multiple_choice`): 2–4 svarmöguleikar, einn réttur. Rétt svar = **1 stig**.
2. **Tölugisk** (`numeric`): t.d. verð eða ártal. Rétta talan og tvö vikmörk eru skráð:
   - innan `tolerance_full` → **2 stig**
   - innan `tolerance_half` → **1 stig**
   - Sá sem er næstur réttu tölunni fær **+1 bónusstig**. Ef fleiri eru jafnnærri fá allir þeir bónusinn.
3. **Já/nei** (`boolean`): rétt = **1 stig**.

Spurningar eru tengdar ákveðnum bjór og birtast fyrir neðan einkunnirnar á meðan sá bjór er virkur. Stjórnandi getur líka búið til **almennar spurningar** (ekki tengdar bjór) og ýtt þeim út sem sérstakri lotu.

### 4.5 Titlar og verðlaun (birt á TV)
Reiknuð sjálfkrafa:

| Titill | Hvað |
|---|---|
| 🏆 **Jólabjór ársins** | Hæsta `score` |
| 👃 **Besta lyktin** / 👅 **Besta bragðið** o.s.frv. | Hæsta meðaltal í hverjum flokki |
| 🎄 **Jólalegasti bjórinn** | Hæsta `christmas` |
| 🌶️ **Umdeildasti bjórinn** | Hæsta `controversy` |
| 🧠 **Gáttaþefur ársins** | Flest stig úr spurningunum (spurningakeppnin) |
| 🎯 **Bjórhvíslarinn** | Einkunnir hans líkjast mest meðaltali hópsins (minnsta meðalfrávik frá `overall_avg`) |
| 🦄 **Sérvitringurinn** | Einkunnir hans líkjast minnst meðaltali hópsins |
| 😇 **Kertasníkir góðvildar** | Hæsta meðaleinkunn sem hann gaf |
| 😈 **Harðasti dómarinn** | Lægsta meðaleinkunn sem hann gaf |
| 🏷️ **Algengasta bragðmerkið** | Fyrir hvern bjór: vinsælasta tagið |

Persónutitlar eru aðeins reiknaðir fyrir þá sem hafa gefið einkunn fyrir minnst helming bjóranna.

---

## 5. Skjár þátttakenda (`index.html`, sími)

Hannaður fyrir síma fyrst (360–430px breidd). Stórir snertifletir, ekkert hover.

1. **Innskráning**
   - „Velkomin(n) í Jólabjórsmakkið 🍺🎄“
   - Reitur: *Nafnið þitt* (skylda, 2–24 stafir). Undir reitnum stendur: „Nafnið birtist á sjónvarpinu“. Ef nafnið er þegar til er spurt „Er þetta þú?“ (ef ekki, fær nýi notandinn upphafsstaf eftirnafns eða tölu, t.d. „Anna 2“).
   - Val á jólasveini (rist með 13 táknum).
   - Valkvætt: ef `event.join_code` er stillt þarf að slá inn kóðann.
   - Hnappurinn „Mæta í smakkið“ býr til `participant` og vistar `participant_id` + `token` í `localStorage`. Ef síðan er endurhlaðin er notandinn enn innskráður. Það má ekki búa til tvo þátttakendur úr sama síma.
2. **Biðskjár** (`lobby`): „Bíddu aðeins, smakkið hefst bráðum ☕“ ásamt fjölda sem er mættur.
3. **Smakkskjár** (`tasting`)
   - Haus: „Bjór 3 af 5“, heiti bjórsins, brugghús, stíll og % (og mynd ef til er).
   - Stjörnuflokkarnir (kafli 4.3), bragðmerki, athugasemd.
   - Spurningar tengdar bjórnum.
   - Staða: „Opið fyrir einkunnir“ eða „Lokað 🔒“. Þegar lokað er verða reitir óvirkir en einkunnirnar sjást.
   - Lítil yfirlitsröð neðst (1 2 3 4 5) sem sýnir hverju notandinn hefur lokið (✓). Hægt er að skoða eldri bjóra ef þeir eru enn opnir.
4. **Niðurstöðuskjár** (`results`): „Fylgstu með sjónvarpinu 📺“ og persónulegt yfirlit: einkunnirnar sem hann gaf, stigin hans og sætið hans.

Ef netið dettur út: borði „Næ ekki sambandi… reyni aftur“, og einkunnir eru settar í biðröð og sendar þegar samband næst aftur.

---

## 6. Sjónvarpsskjár (`tv.html`)

Sýnir **nákvæmlega það sem stjórnandi velur** (`display_state`). Pollar RPC fallið `tv_get_display()` og birtir viðeigandi útlit (sjá 8.2 um hvernig gögnin verða til). Skiptir mjúklega (fade) á milli skjáa.

Skjágerðir (`display_state.mode`):

| mode | Hvað birtist |
|---|---|
| `welcome` | Stór titill, QR kóði (`qr.svg`), slóðin í texta, join-kóði, og **nöfn allra sem eru mættir** með avatar, í „nafnaskýi“ sem stækkar þegar fleiri bætast við (ný nöfn birtast með smá „popp“). Fjöldi efst: „18 mætt“. Ef margir: minnka letrið svo allir komist á skjáinn. |
| `voting_status` | Virkur bjór: númer, heiti og mynd. Framvindustika: **„14 af 18 hafa gefið einkunn“**. Undir henni **nöfn allra**: þeir sem hafa lokið eru í gulli með ✓, hinir dempaðir („bíðum eftir Jóni og Siggu…“). Engar einkunnir sjást. |
| `beer_result` | Niðurstaða eins bjórs: heiti, brugghús, stíll, % og lýsing. Stjörnumeðaltal í hverjum flokki birtist eitt í einu (0,5 sek bil) og síðan topp 3 bragðmerki og nokkrar handvaldar athugasemdir með nafni þess sem skrifaði (stjórnandi getur valið að fela nafnið). |
| `leaderboard_beers` | Röðun allra bjóra eftir `score`, afhjúpuð **neðan frá og upp** (5. sæti fyrst). Stjórnandi ýtir á „næsta“ fyrir hvert sæti. |
| `award` | Einn titill úr 4.5 í einu: stór táknmynd, titill og **nafn sigurvegarans** (eða heiti bjórsins). Confetti/snjór. |
| `leaderboard_people` | Spurningakeppnin: topp 10 þátttakendur með avatar og stig |
| `question_result` | Ein spurning: rétta svarið og hversu margir svöruðu hverju (súlur). Fyrir tölugisk: dreifing gisks og hver var næstur. |
| `message` | Frjáls texti frá stjórnanda (t.d. „Hlé – pizza komin 🍕“) |
| `blank` | Bara kósý bakgrunnur með snjó og arineld/kertaljósi |

Nöfn þátttakenda birtast á TV (mæting, hverjir hafa kosið, sigurvegarar, valdar athugasemdir), en **einstakar einkunnir eru aldrei birtar með nafni**, nema titlarnir í 4.5.

---

## 7. Stjórnborð (`admin.html`, PC)

**Innskráning:** lykilorð (minnst 8 stafir) sem er athugað með `admin_login(password)`. Það skilar **admin-session token** (slembistrengur, gildir í 12 klst, geymdur sem hash í `admin_sessions`). Framendinn geymir tokenið í `sessionStorage` og sendir það með öllum `admin_*` köllum. Hægt að skrá sig út (eyðir sessioninni). Eftir 5 röng lykilorð á 10 mín er lokað fyrir innskráningu í 10 mín.

Útlit: vinstri valmynd og stórt vinnusvæði. Hægra megin er alltaf lítil **forskoðun á TV-skjánum** (iframe af `tv.html?snow=0&preview=1`).

### 7.1 Stjórnstöð („Í beinni“), aðalskjárinn á meðan smakkið stendur
- Fasi: hnappar `Móttaka · Smakk · Niðurstöður`.
- **Bjórar:** lína fyrir hvern bjór:
  `3 · Heiti bjórs · [Virkur ●] · [Opið/Lokað] · 14/18 kosið · [Sýna stöðu á TV] · [Sýna niðurstöðu á TV]`
- **Hverjir eiga eftir:** fyrir virkan bjór, listi yfir nöfn þeirra sem hafa ekki gefið einkunn.
- **Fjöldi:** mættir, virkir síðustu 2 mín, og hversu margir hafa klárað hvern bjór.
- **TV-stýring:** stórir hnappar fyrir hverja skjágerð í kafla 6. Fyrir leaderboard: „Næsta sæti ▶“. Fyrir titla: listi yfir titla og hægt að smella á hvern til að birta hann. Reitur fyrir `message`.
- **Lifandi tölur** (aðeins í admin, ekki á TV): meðaltöl hvers bjórs jafnóðum, svo stjórnandinn viti hvað kemur.
- **Velja athugasemdir:** listi yfir athugasemdir hvers bjórs með haki „sýna á TV“ (stjórnandi velur hvaða athugasemdir birtast í `beer_result`) og hak „fela nafn“.

### 7.2 Uppsetning
- **Viðburður:** heiti, join-kóði (valfrjáls), hvaða einkunnaflokkar eru virkir og hvað þeir heita, bragðmerkjalisti.
- **Bjórar:** bæta við, breyta, eyða, raða (upp/niður). Reitir: númer, heiti, brugghús, stíll, áfengis%, verð (kr.), stutt lýsing, mynd-URL (valfrjálst).
- **Spurningar:** fyrir hvern bjór og almennar. Tegund, texti, möguleikar, rétt svar og vikmörk.
- **Flytja inn/út uppsetningu sem JSON** (svo hægt sé að endurnýta næsta ár).

### 7.3 Þátttakendur
- Listi: avatar, nafn, mætti kl., fjöldi bjóra kláraður og stig.
- Endurnefna, eyða (með staðfestingu; eyðir líka einkunnum hans).

### 7.4 Hreinsa og gögn
Allar aðgerðir krefjast staðfestingarglugga þar sem slá þarf inn orðið **HREINSA**:
- Hreinsa einkunnir eins bjórs
- Hreinsa allar einkunnir og svör (bjórar og spurningar haldast)
- Hreinsa þátttakendur (og þar með allt sem þeir sendu)
- Endurstilla viðburð alveg (allt nema uppsetning)

Ásamt:
- **Flytja út CSV** (einkunnir, svör, þátttakendur) og **JSON** (allt).
- **Prufugögn:** hnappur „Búa til 15 prufuþátttakendur með slembieinkunnum“, aðeins sýnilegur ef viðburðurinn er tómur eða í „prófunarham“. Eyðist með einum smelli.

---

## 8. Gagnagrunnur (Supabase / Postgres)

Settu þetta í `supabase/schema.sql` og útskýrðu í README hvernig það er keyrt (SQL Editor í Supabase).

```sql
create extension if not exists "pgcrypto";

create table events (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Jólabjórsmakkið',
  join_code text,
  phase text not null default 'lobby'
    check (phase in ('lobby','tasting','results')),
  active_beer_id uuid,
  categories jsonb not null default '[
    {"key":"look","label":"Útlit","emoji":"👀","enabled":true},
    {"key":"aroma","label":"Lykt","emoji":"👃","enabled":true},
    {"key":"taste","label":"Bragð","emoji":"👅","enabled":true},
    {"key":"finish","label":"Eftirbragð","emoji":"✨","enabled":true},
    {"key":"christmas","label":"Jólaandi","emoji":"🎄","enabled":true},
    {"key":"overall","label":"Heildareinkunn","emoji":"⭐","enabled":true}
  ]',
  tags jsonb not null default '["Karamella","Súkkulaði","Kaffi","Jólakrydd","Kanill","Negull","Appelsína","Ber","Humlar","Beiskur","Sætur","Malt","Brauð","Reykur","Lakkrís","Vanilla"]',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table beers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  position int not null,               -- 1..N, röð í smakkinu
  name text not null,
  brewery text,
  style text,
  abv numeric(4,1),
  price_isk int,
  description text,
  image_url text,
  voting_open boolean not null default false,
  unique (event_id, position)
);

create table participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  name text not null,                  -- birtist á TV
  avatar text not null,                -- lykill jólasveins, t.d. 'gattathefur'
  secret_token text not null,          -- auðkennir símann, aldrei sent á TV
  is_test boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table ratings (
  id uuid primary key default gen_random_uuid(),
  beer_id uuid not null references beers(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  scores jsonb not null default '{}',  -- {"look":4,"aroma":5,...}
  tags text[] not null default '{}',
  comment text check (char_length(comment) <= 140),
  show_on_tv boolean not null default false,
  hide_name_on_tv boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (beer_id, participant_id)
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  beer_id uuid references beers(id) on delete cascade,  -- null = almenn spurning
  position int not null default 0,
  type text not null check (type in ('multiple_choice','numeric','boolean')),
  prompt text not null,
  options jsonb,                       -- fyrir multiple_choice: ["IPA","Stout",...]
  correct_option int,                  -- index í options
  correct_number numeric,              -- fyrir numeric
  tolerance_full numeric,              -- 2 stig
  tolerance_half numeric,              -- 1 stig
  correct_bool boolean,
  auto_answer text,                    -- null, 'group_avg_bucket' eða 'beats_previous' (sjá kafla 10)
  is_open boolean not null default true
);

create table answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  option_index int,
  number_value numeric,
  bool_value boolean,
  updated_at timestamptz not null default now(),
  unique (question_id, participant_id)
);

create table display_state (
  event_id uuid primary key references events(id) on delete cascade,
  mode text not null default 'welcome',
  payload jsonb not null default '{}', -- t.d. {"beer_id":"...","step":3,"award":"best_nose","text":"..."}
  updated_at timestamptz not null default now()
);

alter table events enable row level security;
alter table beers enable row level security;
alter table participants enable row level security;
alter table ratings enable row level security;
alter table questions enable row level security;
alter table answers enable row level security;
alter table display_state enable row level security;

-- Admin
create table admin_settings (
  id int primary key default 1 check (id = 1),
  password_hash text not null
);
create table admin_sessions (
  token_hash text primary key,
  expires_at timestamptz not null
);
create table admin_login_attempts (
  at timestamptz not null default now(),
  ok boolean not null
);
alter table admin_settings enable row level security;
alter table admin_sessions enable row level security;
alter table admin_login_attempts enable row level security;

-- Engar policies! Aðgangur eingöngu í gegnum föllin í 8.1.
revoke all on all tables in schema public from anon, authenticated;
```

### 8.1 Föll (RPC), í `supabase/functions.sql`

Öll föll: `language plpgsql security definer set search_path = public`. Síðan `revoke execute on function ... from public;` og aðeins `grant execute ... to anon` á þau sem eru talin upp hér. Þátttakendatoken og admin-tokens eru geymd sem **sha256-hash** (`encode(digest(token,'sha256'),'hex')`). Admin-lykilorð með `crypt(pw, gen_salt('bf'))`.

**Þátttakendur** (anon)
| Fall | Lýsing |
|---|---|
| `join_event(p_name, p_avatar, p_join_code)` → `{participant_id, token}` | Staðfestir nafn (2–24 stafir, trim), avatar (einn af 13) og join-kóða. Ef nafn er til: bætir við „ 2“, „ 3“… Takmörk: mest 30 ný skráning á mínútu á hvern viðburð og mest 200 alls. |
| `get_state(p_token)` → json | Fasi, virkur bjór, allir bjórar (heiti, brugghús, stíll, %, mynd, opið/lokað), virkir einkunnaflokkar, tags, opnar spurningar **án réttra svara**, og einkunnir og svör þessa notanda. Uppfærir `last_seen_at`. |
| `save_rating(p_token, p_beer_id, p_scores, p_tags, p_comment)` | Upsert. Villa `beer_closed` ef lokað. Staðfestir að stig séu heiltölur 1–5 og lyklar séu virkir flokkar. |
| `save_answer(p_token, p_question_id, p_option, p_number, p_bool)` | Upsert. Villa ef spurning er lokuð. |
| `get_my_summary(p_token)` → json | Aðeins í `results` fasa: einkunnirnar sem hann gaf, stigin hans og sætið hans. |

**Sjónvarp** (anon)
| Fall | Lýsing |
|---|---|
| `tv_get_display()` → json | `{mode, version, data}`. Sjá 8.2. Skilar aldrei token, rétt svör fyrir lokaðar spurningar eða einkunnir einstaklinga. |

**Admin** (anon, en hvert fall byrjar á `perform admin_check(p_session);` sem kastar villu ef session er ógild eða útrunnin)
| Fall | Lýsing |
|---|---|
| `admin_login(p_password)` → `{session, expires_at}` | Með læsingu eftir 5 röngum tilraunum. |
| `admin_logout(p_session)` | |
| `admin_get_all(p_session)` → json | Allt: viðburður, bjórar, spurningar með réttum svörum, þátttakendur, allar einkunnir og svör. Admin-framendinn reiknar allt út frá þessu. |
| `admin_upsert_event / admin_upsert_beer / admin_delete_beer / admin_reorder_beers` | |
| `admin_upsert_question / admin_delete_question` | |
| `admin_rename_participant / admin_delete_participant` | |
| `admin_set_phase(p_session, p_phase)` / `admin_set_active_beer(p_session, p_beer_id)` | |
| `admin_set_beer_open(p_session, p_beer_id, p_open)` | Lokar líka spurningum þess bjórs þegar lokað er. |
| `admin_set_question_answer(p_session, p_question_id, ...)` | Notað til að vista sjálfreiknuð svör (`auto_answer`) þegar bjór lokast. |
| `admin_set_comment_flags(p_session, p_rating_id, p_show, p_hide_name)` | |
| `admin_set_display(p_session, p_mode, p_payload)` | Sjá 8.2. |
| `admin_reset(p_session, p_scope, p_beer_id, p_confirm)` | `p_confirm` verður að vera `'HREINSA'`. |
| `admin_import(p_session, p_json)` | Flytur inn uppsetningu (viðburð, bjóra, spurningar). |
| `admin_seed_test_data(p_session)` / `admin_delete_test_data(p_session)` | |

**Aðeins í SQL Editor** (ekkert grant til anon)
- `admin_set_password(p_password)`: setur eða breytir admin-lykilorði.

### 8.2 Hvernig sjónvarpið fær gögnin
Þar sem enginn þjónn er til reiknar **admin-síðan** niðurstöðurnar:
- `lib/scoring.ts` (TypeScript, með **einingaprófum** í Vitest) reiknar meðaltöl, röðun, stig og titla út frá `admin_get_all`.
- Þegar stjórnandi velur niðurstöðuskjá (`beer_result`, `leaderboard_beers`, `award`, `leaderboard_people`, `question_result`) reiknar admin-síðan **tilbúinn payload** (allt sem TV þarf að sýna, þegar sniðið, t.d. `"4,3"`) og vistar hann með `admin_set_display`. TV birtir aðeins það sem stendur í payloadinu.
- **Lifandi skjáir** (`welcome`, `voting_status`) eru reiknaðir **í SQL** inni í `tv_get_display()` í hvert sinn: nöfn og avatarar mættra, fjöldi, og hverjir hafa gefið einkunn fyrir virkan bjór. Þá virka þeir þó að admin-síðan sé lokuð.
- `version` = `display_state.updated_at` + fjöldi einkunna, svo TV teikni aðeins upp á nýtt þegar eitthvað breytist.
- Þegar bjór lokast reiknar admin-síðan svör við `auto_answer`-spurningum og vistar þau með `admin_set_question_answer`.
- **CSV/JSON útflutningur** er búinn til í vafranum í admin (úr `admin_get_all`), ekki á þjóni.

---

## 9. Framendi ↔ Supabase

Það eru engin eigin API endpoints. Allt eru RPC köll (kafli 8.1):
- Sími og admin: `supabase.rpc('fall', {...})` í gegnum þunnt lag í `src/lib/api.ts` með tögum (types) fyrir hvert fall.
- Sjónvarp: XHR á `/rest/v1/rpc/tv_get_display`.
- Inntak staðfest bæði í framenda (zod) og í SQL-föllunum (SQL er það sem gildir).
- Villur úr föllunum eru með þekktum kóðum (`raise exception 'beer_closed'` o.s.frv.) sem framendinn þýðir yfir í vinaleg íslensk skilaboð.

---

## 10. Dæmi um spurningar (fyrir README / prufugögn)

Stjórnandi aðlagar þær að sínum bjórum. Þar sem fólk sér bjórana (og miðann) eiga spurningarnar að snúast um það sem **stendur ekki** á miðanum. Prufugögnin eiga að innihalda tilbúin snið eins og þessi:

**Tölugisk**
- „Hvað kostar hann í Vínbúðinni (kr.)?“ (±10% / ±25%)
- „Hvaða ár kom þessi bjór fyrst á markað?“ (±1 ár / ±3 ár)
- „Hversu margar hitaeiningar eru í einni dós/flösku?“
- „Hversu margar tegundir af jólabjór komu í Vínbúðina í ár?“ (almenn)

**Fjölval**
- „Hvað heldurðu að verði meðaleinkunn hópsins fyrir þennan bjór?“ (1–2 / 2–3 / 3–4 / 4–5). Svarið er reiknað eftir að bjórnum er lokað.
- „Hvaða krydd eða hráefni er í honum?“ (ef það stendur ekki á miðanum)
- „Hver í deildinni myndi helst velja þennan bjór?“ (skoðanaspurning)
- „Hvað passar best með þessum bjór?“ (Hangikjöt / Laufabrauð / Smákökur / Skata). Hér er ekkert rétt svar, sjá athugasemd.

**Já/nei**
- „Verður þessi bjór ofar en bjórinn á undan í lokaröðuninni?“ (reiknað sjálfkrafa)

Fyrir spurningar sem svarast út frá einkunnum hópsins („verður hann ofar…“, „meðaleinkunn hópsins“) þarf að vera hægt að reikna svarið sjálfkrafa úr `ratings` þegar bjórnum er lokað. Bættu við dálki `auto_answer text` í `questions` (t.d. `'group_avg_bucket'`, `'beats_previous'`). Ef hann er stilltur er rétta svarið reiknað, ekki slegið inn.

**Athugasemd:** leyfðu líka **„skoðanaspurningar“** án rétts svars (`correct_* = null`). Þær gefa engin stig en eru birtar sem súlurit á TV („Hvað passar best með bjór 2?“). Þær eru oft skemmtilegastar.

---

## 11. Gæði, prófanir og aðgengi

- Einingapróf fyrir `lib/scoring.ts`: meðaltöl, tölugisk-stig og bónus, jafntefli, titlar með of fáum einkunnum, og tómur viðburður.
- `supabase/tests.sql`: einföld próf sem hægt er að keyra í SQL Editor, t.d. að anon geti **ekki** lesið töflur beint (`select * from ratings` á að mistakast), að `get_state` skili ekki réttum svörum, og að `admin_*` föll hafni ógildri session.
- Valkvætt: Playwright smoke-próf á móti staðbundnu Supabase (`supabase start`): join → gefa einkunn → admin lokar → TV sýnir `voting_status` með réttum fjölda.
- Ekkert hrun ef 0 þátttakendur, 0 einkunnir eða bjór án spurninga. Sýna vinalegan „Engin gögn enn ❄️“ texta.
- Íslenskar tölur: kommur í aukastöfum (`4,3`), `toLocaleString('is-IS')`.
- Litaskil uppfylla WCAG AA. Stjörnurnar hafa `aria-label` („4 af 5 stjörnum“).
- Prófaðu sjónvarpssíðuna í gömlum vafra, eða í það minnsta með ES5-kóða (keyra `public/tv.js` í gegnum `acorn --ecma5` í CI eða sem npm script `check:tv`).

---

## 12. Röð verksins

1. Setja upp Vite + TS + Preact + Tailwind (multi-page), `.env.example`, `scripts/make-config.mjs`, `scripts/make-qr.mjs` og GitHub Actions deploy á Pages.
2. `supabase/schema.sql` + `supabase/functions.sql` + `supabase/tests.sql`.
3. `src/lib/scoring.ts` + einingapróf.
4. `index.html` símaskjárinn (innskráning → biðskjár → smakk).
5. `admin.html`: innskráning, uppsetning bjóra og spurninga, stjórnstöð.
6. `tv.html` (ES5) + `tv_get_display` + payloads frá admin.
7. Spurningar, titlar, `results` fasi.
8. Hreinsun, útflutningur, prufugögn.
9. Jólaútlit fínpússað (snjór, ljósasería, prjónamynstur, hreyfingar þegar niðurstöður birtast).
10. `README.md` á íslensku, skref fyrir skref: búa til Supabase-verkefni, keyra SQL-skrárnar, setja admin-lykilorð, setja GitHub Actions variables, kveikja á GitHub Pages (Source: GitHub Actions), og **„Gátlisti fyrir smakkdaginn“** (sjá 13).

---

## 13. Gátlisti fyrir smakkdaginn (fer í README)

- [ ] Opna Supabase-verkefnið daginn áður. Frí verkefni sofna eftir viku án notkunar.
- [ ] Setja inn bjóra og spurningar og flytja uppsetninguna út sem JSON (öryggisafrit).
- [ ] Keyra „prufugögn“, renna í gegnum allt flæðið á TV og eyða prufugögnum.
- [ ] Opna `tv.html` í sjónvarpinu nokkrum dögum fyrr. Ef það virkar ekki, prófa `tv.html?snow=0`. Ef það dugar ekki: plan B, fartölva eða Chromecast við sjónvarpið.
- [ ] Raða bjórunum upp í sömu röð og í appinu (1–5), t.d. með númeramiðum á borðinu.
- [ ] Hafa vatn og kex/brauð á borðinu á milli bjóra 😉
