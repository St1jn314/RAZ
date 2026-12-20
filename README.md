# RAZ – oefenvragen Reanimatie en EHBO

Statische website die per sessie 20 willekeurige meerkeuzevragen (4 opties) stelt over
Hoofdstuk 6 – Reanimatie en EHBO van de opleiding Redder aan Zee (2024-2025), met giscorrectie
en een resultaatoverzicht op het einde.

- `index.html`, `style.css`, `app.js` – de site (geen build-stap, geen externe afhankelijkheden)
- `hoofdstukken/h4.js` – Hoofdstuk 4, Gevaarsituaties en meteorologie (154 vragen)
- `hoofdstukken/h5.js` – Hoofdstuk 5, Werk- en hulpmiddelen (140 vragen)
- `hoofdstukken/h6.js` – Hoofdstuk 6, Reanimatie en EHBO (274 vragen). De eerste optie is telkens het juiste
  antwoord; de app schudt de volgorde.
- `CNAME` – eigen domein `raz.cdrone.eu` voor GitHub Pages

## Scoring
Juist +1, fout −⅓, blanco 0. Score op 20, nooit lager dan 0.

## Publiceren (GitHub Pages)
1. Repo → Settings → Pages → Source: *Deploy from a branch*, branch `main`, map `/ (root)`.
2. Bij je DNS-provider voor `cdrone.eu`: een CNAME-record `raz` → `st1jn314.github.io`.
3. In Settings → Pages: vink *Enforce HTTPS* aan zodra het certificaat klaar is.

## Nieuw hoofdstuk toevoegen
1. Kopieer `hoofdstukken/h6.js` naar bv. `hoofdstukken/h3.js` en pas `nr`, `titel`, `kort`, `delen` en `vragen` aan.
2. Voeg in `index.html` onder de andere hoofdstukken een regel toe: `<script src="hoofdstukken/h3.js"></script>`.

De startpagina toont het hoofdstuk dan automatisch.

## Vragen toevoegen
Voeg een regel toe in de `vragen`-lijst van het hoofdstuk:
`{d:6,q:"Vraag?",o:["Juist","Fout 1","Fout 2","Fout 3"],u:"Korte uitleg."},`
