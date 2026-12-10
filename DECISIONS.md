# Ákvörðunarskrá

- **Hýsing og slóðir.** Notum GitHub Pages á `/bjor/`. Sjónvarpið notar `tv.html` eins og í kafla 1. Þar sem Pages býður ekki upp á rewrite fyrir `/tv` fylgir engin slík slóð. `PUBLIC_BASE_URL` ræður undirmöppu og QR-kóða.
- **Mörk áfanga A.** `admin.html` og `tv.html` eru staðgenglar. SQL í A inniheldur töflur, stofnviðburð, þátttakenda-RPC fyrir skráningu, stöðu og einkunnir og grunninn að admin-auðkenningu. Stjórnborð, TV-RPC, svör og persónuleg stig bætast við í B. Hreinsun, útflutningur og prufugagnastjórnun eru í C.
- **Skráning úr sama vafra.** Vafrinn vistar slembiauðkenni fyrir fyrsta kall. Sama kall má endurtaka, jafnvel þótt svarið hafi tapast. Aðrir geta ekki endurheimt skráningu með nafni einu. Ef annað tæki notar sama nafn er boðið upp á tölusuffíx.
- **Upplýsingar fyrir skráningu.** `get_lobby()` sýnir heiti og fasa viðburðar og hvort kóða sé krafist. Hann skilar kóðanum aldrei.
- **Öryggi og læsing.** Leitarstígur RPC notar `pg_catalog, public, extensions, pg_temp` svo `pgcrypto` virki líka í hefðbundinni Supabase-uppsetningu. Misheppnuð admin-innskráning skilar kóða í JSON svo skráning tilraunar sé vistuð. Takmörkunin gildir fyrir allt verkefnið.
- **Jafntefli.** Titlar geta fengið fleiri en einn sigurvegara. Notum þýðisstaðalfrávik fyrir heildareinkunnir og birtum umdeildistitil aðeins þegar minnst tvær einkunnir liggja fyrir. Persónutitlar krefjast heildareinkunnar fyrir minnst helming bjóranna.
