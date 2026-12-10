# Jólabjórsmakkið

Áfangi A inniheldur þátttakendaskjá, skráningu og einkunnagjöf. Áfangi B bætir við stjórnborði, sjónvarpsstýringu, spurningakeppni og titlum.

## Prófa á tölvunni

Notaðu Node.js 22.12 eða nýrra. Keyrðu `npm ci`, afritaðu `.env.example` í `.env.local` og fylltu inn Supabase-slóð og opinbera anon-lykilinn. Keyrðu `npm run dev`. Hægt er að sannreyna smíðina með `npm run build`, `npm test`, `npm run check:tv` og `npm run test:sql`.

## Tengja Supabase og GitHub Pages

1. Fyrir nýtt Supabase-prufuverkefni skaltu keyra `supabase/schema.sql`, `supabase/functions.sql` og loks `supabase/phase-b.sql` í SQL Editor. **Ef áfangi A er þegar uppsettur skaltu eingöngu keyra `supabase/phase-b.sql` einu sinni áður en PR fyrir B er sameinað.** Einkunnir og skráningar úr A haldast. Keyrðu `supabase/tests.sql` eða `supabase/tests-phase-b.sql` eingöngu í tómu prufuverkefni.
2. Settu admin-lykilorð í SQL Editor með `select public.admin_set_password('...');`. Settu þitt eigið lykilorð í stað punktanna og vistaðu það í lykilorðageymslu.
3. Í GitHub skaltu fara í **Settings → Secrets and variables → Actions → Variables**. Settu `SUPABASE_URL`, `SUPABASE_ANON_KEY` (opinbera legacy anon-lykilinn fyrir RPC og sjónvarp) og `PUBLIC_BASE_URL=https://xtrausti.github.io/bjor/`.
4. Veldu **Settings → Pages → Source → GitHub Actions**. Þegar PR hefur verið sameinað í `main` keyrir birting sjálfkrafa.

## Prófa skráningu og smakk með stjórnborðinu

1. Opnaðu [stjórnborðið](https://xtrausti.github.io/bjor/admin.html) og skráðu þig inn. Bættu við tveimur bjórum undir **Bjórar** og prófaðu að breyta röðinni.
2. Opnaðu [sjónvarpsskjáinn](https://xtrausti.github.io/bjor/tv.html), veldu **Móttaka og QR-kóði** undir **Í beinni** og skannaðu kóðann í síma. Hann á að opna [þátttakendasíðuna](https://xtrausti.github.io/bjor/). Skráðu þig og sjáðu nafnið birtast á sjónvarpinu.
3. Bættu við fjölvali, tölugiski og já/nei-spurningu. Veldu **Smakk**, veldu bjór og opnaðu einkunnir. Sendu einkunn og svör í símanum. Sýndu atkvæðastöðuna á TV og athugaðu að engin einkunn eða rétt svar birtist þar.
4. Lokaðu bjórnum og birtu niðurstöðu. Prófaðu líka almenna spurningalotu, titil, bjólaröðun neðan frá og persónuleg stig í fasanum **Niðurstöður**.

Ef gamli sjónvarpsvafrinn ræður ekki við HTTPS eða JavaScript skaltu tengja fartölvu eða Chromecast og opna eða varpa `tv.html`. `tv.html?snow=0` slekkur á snjó og konfetti.

Sjónvarpsslóðin er opinber. Á móttökuskjá og atkvæðaskjá sjást nöfn þátttakenda. Notaðu gælunöfn ef hópurinn vill halda fullum nöfnum utan skjásins.

## Prófa smakk án stjórnborðs

Opnaðu síðuna í síma og skráðu þig. Endurhladdu hana og staðfestu að þú sért enn skráð á biðskjánum. Ef þú vilt æfa einkunnagjöf áður en stjórnborðið kemur má keyra eftirfarandi í SQL Editor í tómu prufuverkefni **eftir að þú hefur skráð þig**:

```sql
with demo as (
  insert into public.beers (event_id, position, name, brewery, style, abv, voting_open)
  select id, 1, 'Prufubjór', 'Prufubrugg', 'Jólaöl', 5.0, true from public.events where is_active
  returning id, event_id
)
update public.events e set phase = 'tasting', active_beer_id = demo.id
from demo where e.id = demo.event_id;
```

Gefðu stjörnur, veldu bragðmerki og skrifaðu athugasemd. Athugaðu að „Vistað ✓“ komi upp og að gildin haldist eftir endurhleðslu. Slökktu tímabundið á netinu meðan skjárinn er opinn, breyttu einkunninni og tengdu aftur. Prófaðu að loka bjórnum með `update public.beers set voting_open = false where name = 'Prufubjór';`. Eftir næstu athugun eiga reitirnir að lokast.
