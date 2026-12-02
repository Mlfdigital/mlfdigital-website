# MLF Digital – nettsiden (mlfdigital.no)

Svar Mats kort og på norsk bokmål. Han er ofte på mobilen.

## Viktig om publisering
- Repoet er offentlig, og `main` publiseres rett til mlfdigital.no (GitHub Pages, se `CNAME`).
- Jobb alltid på en egen gren og lag en pull request. Ikke push til `main` uten at Mats har sagt ja.
- Aldri API-nøkler, passord, tokens eller kundedata i repoet. Alt her er synlig for alle.

## Faste regler for innholdet
- Bare kampanjeprisen: 3 500 kr + 499 kr/mnd eks. mva (gjelder t.o.m. 31.12.2026). Ingen falsk førpris.
- Ingen kundenavn eller logoer uten avtale med kunden.
- Ingen falske anmeldelser, sitater eller tall.
- Behold teksten «Lokal gutt med drømmer større enn fjella» og den personlige tonen.

## Kvalitet (målt med Lighthouse 02.12.2026)
- Mobil: ytelse 47, tilgjengelighet 92, beste praksis 100, SEO 100. PC: ytelse 69.
- Største problem: mye JavaScript på hovedtråden (ca. 9 s på mobil). Mål: ytelse over 80 på mobil.
- Andre funn: bilder uten `width`/`height`, for lav kontrast, dialog uten navn, overskrifter i feil rekkefølge.
- Ikke gjør siden tregere. Sjekk på mobil før du foreslår at noe er ferdig.

## Spar kvote
- `/clear` når temaet byttes. Les bare filene som trengs (`index.html` er over 600 kB).
- Bruk `/plan` før større endringer, og `/code-review` før pull request.

Kommandoene i `.claude/commands` og reglene i `.claude/rules` er hentet fra Everything Claude Code (MIT, se `.claude/ECC-LICENSE`).
