# Ákvörðunarskrá

- **Hýsing og slóðir.** Notum GitHub Pages á `/bjor/`. Sjónvarpið notar `tv.html` eins og í kafla 1. Þar sem Pages býður ekki upp á rewrite fyrir `/tv` fylgir engin slík slóð. `PUBLIC_BASE_URL` ræður undirmöppu og QR-kóða.
- **Mörk áfanga A.** `admin.html` og `tv.html` eru staðgenglar. SQL í A inniheldur töflur, stofnviðburð, þátttakenda-RPC fyrir skráningu, stöðu og einkunnir og grunninn að admin-auðkenningu. Stjórnborð, TV-RPC, svör og persónuleg stig bætast við í B. Hreinsun, útflutningur og prufugagnastjórnun eru í C.
- **Skráning úr sama vafra.** Vafrinn vistar slembiauðkenni fyrir fyrsta kall. Sama kall má endurtaka, jafnvel þótt svarið hafi tapast. Aðrir geta ekki endurheimt skráningu með nafni einu. Ef annað tæki notar sama nafn er boðið upp á tölusuffíx.
- **Upplýsingar fyrir skráningu.** `get_lobby()` sýnir heiti og fasa viðburðar og hvort kóða sé krafist. Hann skilar kóðanum aldrei.
- **Aðgangur að stjórnborði.** Eigandi valdi opinbert stjórnborð án innskráningar. `open-dashboard.sql` opnar stjórnborðsaðgerðirnar í RPC. Töflurnar halda RLS og þátttakendalyklar eru áfram faldir. Leitarstígur RPC notar `pg_catalog, public, extensions, pg_temp` svo `pgcrypto` virki líka í Supabase.
- **Jafntefli.** Titlar geta fengið fleiri en einn sigurvegara. Notum þýðisstaðalfrávik fyrir heildareinkunnir og birtum umdeildistitil aðeins þegar minnst tvær einkunnir liggja fyrir. Persónutitlar krefjast heildareinkunnar fyrir minnst helming bjóranna.
- **Áfangi B og eldri gögn.** B notar sérstaka SQL-viðbót sem er keyrð einu sinni og varðveitir gögnin úr A. Venjulegar spurningar lokast með bjórnum. Almenn lota notar Smakk-fasann og hefur eigin opna/loka-stýringu.
- **Rétt svör á TV.** Kafli 6 krefst afhjúpunar og kafli 8.1 bannar afhendingu réttra svara. Túlkunin er að rétt svar birtist aðeins í `question_result` þegar stjórnandi velur lokaða spurningu til birtingar. Þátttakenda-RPC skilar aldrei réttum svörum.
- **Titlar og röðun.** Afhjúpun bjóralista vistar aðeins sætin sem hafa verið sýnd. Persónuleg stig eru fryst þegar farið er í Niðurstöður. Ferlar C (hreinsun og útflutningur) eru utan þessa áfanga.
- **Sjónvarp.** QR-kóðinn í móttöku vísar á `PUBLIC_BASE_URL`, þátttakendasíðuna. Við marga þátttakendur skiptir nafnaskýið um síðu á sex sekúndna fresti til að halda læsilegri stærð.
