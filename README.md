# SIIVOUSPALVELUT.FI

Siivousyritysten haku- ja vertailupalvelun ensimmäinen julkinen versio. Vaalea pinkki, valkoinen ja hiilenharmaa, vahva suuraakkoslogo sekä yhtenäiset kuvitteelliset brändikasvot.

## Julkaisu

- GitHub: https://github.com/henkkaha/siivouspalvelut
- GitHub Pages: https://henkkaha.github.io/siivouspalvelut/
- Julkaisulähde: `main`, repositorion juuri (`/`).
- `.nojekyll` pitää sivuston tavallisena staattisena HTML/CSS/JavaScript-sivustona.
- Oma `siivouspalvelut.fi`-verkkotunnus ei ole tässä julkaisussa kytketty. `CNAME`-tiedostoa ei ole lisätty.

## Mitä ensimmäisessä versiossa toimii

- Responsiivinen etusivu, palvelu- ja aluehaku sekä yrityskohtaiset tiedot.
- Julkisista ensisijaisista lähteistä koottu 9 yrityksen aloitusaineisto.
- Yritysten rinnakkaisvertailu ja suorat puhelin-, sähköposti- ja verkkosivulinkit.
- Tarjouspyynnön valmistelu asiakkaan omaan sähköpostiohjelmaan, kun yrityksen julkinen sähköpostiosoite on varmennettu.
- Arvioinnin periaatteet, yrityksille suunnattu 50 €/vuosi -mallin esittely ja usein kysytyt kysymykset.

## Julkaisun rajat

Tämä on staattinen ensimmäinen julkaisu. Sivusto ei vielä vastaanota asiakasarvioita, varmista palvelutapahtumia, avaa yritystunnuksia, peri vuosimaksuja eikä lähetä tarjouspyyntöjä palvelimelta. Sähköpostitoiminto avaa asiakkaan sähköpostiohjelman; asiakas lähettää viestin itse. Yritysten hinnastoja, saatavuutta tai asiakkaiden arvioita ei ole keksitty.

50 €/vuosi on konseptin suunniteltu vuosihinta. Lopulliset myyntiehdot ja arvonlisäveron käsittely vahvistetaan ennen maksamisen avaamista. Ensimmäinen versio ei tarjoa tilausta tai kassaa.

## Aineisto ja lähteet

Yritystiedot ovat tiedostossa `data/companies.json`. Tietokohtaiset lähteet ja rajaukset ovat tiedostossa `data/sources.md`. Aineisto on tarkistettu 9.12.2026. Julkinen yritysprofiili ei tarkoita yhteistyösopimusta yrityksen kanssa. Toiminta-alue ei takaa palvelun saatavuutta jokaiseen osoitteeseen.

`verifiedReviews: 0` tarkoittaa tämän palvelun omien varmennettujen arvioiden määrää. Se ei ole arvio yrityksen maineesta muissa palveluissa. `price: null` tarkoittaa, ettei tähän julkaisuun ole varmennettu vertailukelpoista hintaa.

## Yksityisyys

Sivusto ei käytä analytiikkaseurantaa tai markkinointievästeitä eikä tallenna asiakkaan tarjouspyynnön henkilötietoja palvelimelle. Ulkoiset yrityslinkit johtavat kyseisten yritysten omiin palveluihin. GitHub Pagesin normaali palvelinlokitus on GitHubin käsittelemää. Julkiseen GitHub-palautteeseen ei pidä kirjoittaa henkilötietoja tai asiakkaiden osoitteita.

## Paikallinen käyttö

```bash
python -m http.server 8080
```

Avaa `http://localhost:8080`. HTTP-palvelin tarvitaan JSON-aineiston lataamiseen; pelkkä `file://` ei vastaa julkaisuympäristöä.

## Rakenne

- `index.html`: käyttöliittymä ja semanttinen rakenne
- `styles.css`: responsiivinen brändi ja ulkoasu
- `app.js`: haku, vertailu, profiilit ja yhteydenotot
- `assets/brand-cleaners.webp`: tekoälyllä luotu kuva kuvitteellisista brändihahmoista
- `data/companies.json`: julkiset yritystiedot
- `data/sources.md`: aineiston alkuperä ja rajaukset

## Seuraava toteutusvaihe

Katso `ROADMAP.md`. Maksaminen, muokkausoikeuksien varmennus, asiakasarviot ja automaattiset sähköpostit toteutetaan todennetun taustapalvelun kautta. Palvelinavaimia tai salaisuuksia ei koskaan lisätä julkiseen repositorioon tai selainkoodiin.
