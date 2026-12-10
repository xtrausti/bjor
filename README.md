# Jólabjórsmakkið

Jólabjórsmakkið er vefleikur fyrir sameiginlegt smakk. Þátttakendur gefa bjórum einkunnir og svara spurningum í símanum. Úr stjórnborðinu er hægt að opna lotur, birta stöðuna á sjónvarpi og flytja niðurstöður út.

- [Þátttakendasíða](https://xtrausti.github.io/bjor/)
- [Stjórnborð](https://xtrausti.github.io/bjor/admin.html)
- [Sjónvarpsskjár](https://xtrausti.github.io/bjor/tv.html)

## Prófa á tölvunni

Notaðu Node.js 22.12 eða nýrra. Keyrðu `npm ci`, afritaðu `.env.example` í `.env.local` og fylltu inn Supabase-slóð og opinbera anon-lykilinn. Keyrðu `npm run dev`. Hægt er að sannreyna smíðina með `npm run build`, `npm test`, `npm run check:tv` og `npm run test:sql`.

## Setja upp Supabase og GitHub Pages

1. Veldu **New project** í [Supabase](https://supabase.com/dashboard) og bíddu þar til gagnagrunnurinn er tilbúinn.
2. Opnaðu **SQL Editor → New query** og keyrðu eina skrá í einu úr möppunni `supabase` í þessari röð.
   1. `schema.sql`
   2. `functions.sql`
   3. `phase-b.sql`
   4. `open-dashboard.sql`
   5. `phase-c.sql`
   6. `photo-ballots.sql`
   7. `tasting-results.sql`
   8. `late-registration.sql`
   9. `tv-star-winners.sql`
3. Ef þú ert að uppfæra núverandi leik úr áfanga B með opnu stjórnborði skaltu eingöngu keyra `phase-c.sql` og gera það áður en vefurinn er birtur. Það skref varðveitir núverandi gögn.
4. Sæktu **Project URL** úr **Connect** í Supabase og opinbera **`anon`**-lykilinn úr **Settings → API Keys**. Sjónvarpsskjárinn notar legacy `anon`-lykilinn. [Leiðbeiningar Supabase um API-lykla](https://supabase.com/docs/guides/getting-started/api-keys).
5. Opnaðu **Settings → Secrets and variables → Actions → Variables** í GitHub. Bættu við eftirfarandi breytum.
   - `SUPABASE_URL` er Project URL úr Supabase.
   - `SUPABASE_ANON_KEY` er opinberi `anon`-lykillinn.
   - `PUBLIC_BASE_URL` er opinber slóð þátttakendasíðunnar, með `/` í lokin, t.d. `https://xtrausti.github.io/bjor/`. Hún ræður hvert QR-kóðinn vísar.
6. Veldu **Settings → Pages → Source → GitHub Actions**. Sameining í `main` ræsir smíði, prófanir og birtingu. [Leiðbeiningar GitHub um birtingu](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

Stjórnborðið er opinbert og opnast án lykilorðs. Allir geta skoðað, flutt út og hreinsað gögn leiksins. Hafðu aðeins gögn hér sem mega vera opinber. Geymdu þjónustulykla og lykilorð gagnagrunnsins í lykilorðageymslu.

## Prófa skráningu og smakk með stjórnborðinu

1. Opnaðu [stjórnborðið](https://xtrausti.github.io/bjor/admin.html). Bættu við tveimur bjórum undir **Bjórar** og prófaðu að breyta röðinni.
2. Opnaðu [sjónvarpsskjáinn](https://xtrausti.github.io/bjor/tv.html), veldu **Móttaka og QR-kóði** undir **Í beinni** og skannaðu kóðann í síma. Hann á að opna [þátttakendasíðuna](https://xtrausti.github.io/bjor/). Skráðu þig og sjáðu nafnið birtast á sjónvarpinu.
3. Bættu við fjölvali, tölugiski og já/nei-spurningu. Veldu **Smakk**, veldu bjór og opnaðu einkunnir. Sendu einkunn og svör í símanum. Sýndu atkvæðastöðuna á TV og athugaðu að engin einkunn eða rétt svar birtist þar.
4. Lokaðu bjórnum og birtu niðurstöðu. Prófaðu líka almenna spurningalotu, titil, bjólaröðun neðan frá og persónuleg stig í fasanum **Niðurstöður**.

Til að nota myndaval skaltu haka við **Einfalt atkvæðablað** undir **Viðburður**, velja einkunnaflokka og bæta HTTPS-myndaslóð við hvern bjór. Bættu verðspurningu við með orðalaginu **Hvað kostar hann?**, skráðu fjögur verð í krónum og merktu það rétta. **Smakk** opnar alla bjóra samtímis. **Niðurstöður** lokar atkvæðagreiðslunni og sýnir niðurstöður allra á sjónvarpinu. Skjárinn sýnir hversu langt meðalgisk hópsins var yfir eða undir réttu verði.

Skráning er opin í **Móttöku** og **Smakki**. Þau sem mæta seint geta skannað QR-kóðann og farið beint í atkvæðagreiðsluna. Skráning lokast þegar **Niðurstöður** eru valdar.

Sjónvarpið sýnir öll niðurstöðuspjöld samtímis og skalar þau eftir skjástærð og fjölda bjóra.

Ef gamli sjónvarpsvafrinn ræður ekki við HTTPS eða JavaScript skaltu tengja fartölvu eða Chromecast og opna eða varpa `tv.html`. `tv.html?snow=0` slekkur á snjó og konfetti.

Sjónvarpsslóðin er opinber. Á móttökuskjá og atkvæðaskjá sjást nöfn þátttakenda. Notaðu gælunöfn ef hópurinn vill halda fullum nöfnum utan skjásins.

## Hreinsun, prufugögn og öryggisafrit

Opnaðu flipann **Gögn** í stjórnborðinu.

- **Uppsetning · JSON** vistar heiti viðburðar, valfrjálsan aðgangskóða, flokka, bjóra og spurningar. Þú getur flutt skrána inn síðar þegar enginn þátttakandi er skráður. Innflutningur kemur í stað uppsetningarinnar sem fyrir er.
- **Öll gögn · JSON** vistar stöðu leiksins með þátttakendum, einkunnum, svörum og röðun. **CSV**-hnapparnir vista einkunnir, svör og þátttakendur í sér skrám. Aðgangsauðkenni þátttakenda fylgja aldrei útflutningi.
- **Sækja dæmi um uppsetningu** gefur þér tilbúna bjóra og dæmi um spurningar. Flyttu skrána inn og veldu **Búa til 15 prufuþátttakendur með slembieinkunnum**. Prófaðu atkvæðaskjá, spurningar og titla. **Fjarlægja prufugögn** eyðir prufuþátttakendum og þeirra einkunnum og svörum.
- **Hreinsa gögn** býður upp á fjórar aðgerðir. Slá þarf inn `HREINSA` til staðfestingar. Við hreinsun einkunna lokast viðkomandi lotur þar til þær eru opnaðar aftur. **Endurstilla viðburð** heldur bjórum og spurningum, tæmir þátttöku og færir leikinn og sjónvarpið aftur í móttöku.

## Gátlisti fyrir smakkdaginn

- [ ] Opnaðu Supabase-verkefnið daginn áður og athugaðu hvort það sé virkt. Frí verkefni geta farið í hlé eftir viku með lítilli virkni. [Leiðbeiningar um hlé og endurvirkjun](https://supabase.com/docs/guides/platform/free-project-pausing).
- [ ] Settu inn bjóra og spurningar og vistaðu **Uppsetning · JSON** sem öryggisafrit.
- [ ] Búðu til prufugögn, farðu í gegnum flæðið á sjónvarpinu og fjarlægðu þau að prófun lokinni.
- [ ] Prófaðu `tv.html` á sjónvarpinu fyrirfram og skannaðu QR-kóðann með síma. Prófaðu `tv.html?snow=0` ef skjárinn er þungur í keyrslu. Notaðu fartölvu eða Chromecast ef sjónvarpsvafrinn ræður illa við síðuna.
- [ ] Raðaðu bjórunum á borðið í sömu röð og í leiknum og hafðu vatn og kex eða brauð við höndina.
