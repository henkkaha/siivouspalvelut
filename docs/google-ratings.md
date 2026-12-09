# Google-arviot: toteutettu yhteys ja käyttöönotto

Tarkistettu 9.12.2026. **Koodi on tehty, mutta Google-yhteys on pois päältä.** Oikeaa Google Cloud -avainta, laskutusta tai palvelua ei ole otettu käyttöön. Testeissä käytetään paikallista komponenttijäljitelmää; oikeaa Googlen komponenttia ei ole vielä voitu testata avaimella.

## Toteutusvalinta

Sivusto käyttää Googlen omaa **Places UI Kit** -komponenttia. Uusien ETA-laskutustilien Places API -käyttötavat on rajattu erikseen, eikä itsenäinen siivousyritysten vertailuhakemisto selvästi sisälly luetteloon. Googlen ohje nimeää UI Kitin vaihtoehdoksi, johon nämä käyttötaparajoitukset eivät sovellu. Siksi tähän projektiin ei rakennettu yleistä REST-arvosanaproxya tai Google Maps -sivujen kerääjää. [ETA-ohje](https://developers.google.com/maps/comms/eea/places) · [Places API:n ETA-käyttötavat](https://cloud.google.com/terms/maps-platform/eea-places-api-permitted-uses)

`gmp-place-details-compact` sisältää vain `gmp-place-rating`-sisällön ja Googlen lähdemerkinnän. Komponentti näyttää arvosanan ja arviomäärän Googlen määrittämässä muodossa. Sivuston oma teksti nimeää toimipisteen. Googlen sisältöä ei piiloteta, leikata eikä lueta komponentin sisäisestä DOMista. Komponentin vähimmäisleveydeksi on asetettu 180 px ja korkeus määräytyy sisällöstä. Sijoituspaikka on arvioiden lisätietoikkuna; nykyisen yrityskortin kapea oikea sarake on liian pieni. [Komponentin sisältö ja mitat](https://developers.google.com/maps/documentation/javascript/places-ui-kit/place-details) · [Sallitut tyylimuutokset](https://developers.google.com/maps/documentation/javascript/places-ui-kit/custom-styling)

Googlen ohjelmointirajapinta antaa UI Kitin elementistä vain tunnisteen ja kartan kohdistamiseen tarkoitetut sijaintikentät. Se ei anna arvosanaa tai arviomäärää oman kompaktin numeron tekemiseen. Adapteri palauttaa lataustilan, ei arvion sisältöä. Tämä ei ole arvosanojen tuonti `companies.json`-tiedostoon. [Ohjelmallisesti saatavat kentät](https://developers.google.com/maps/documentation/javascript/adopt-places-ui-kit#access-element-data-programmatically)

## Tiedostot

- `integrations/google-ratings.js`: selainadapteri, laiska SDK-lataus, virhetilat ja toimipisteen nimeäminen.
- `integrations/google-ratings.css`: Googlen dokumentoidut ulkoasuominaisuudet.
- `integrations/google-ratings.config.json`: pois päältä oleva asetus ja yhdeksän yrityksen profiilitunnisteet.
- `integrations/find-google-place-ids.mjs`: erillinen ylläpitäjän ID-haku, joka ei tuo arvosanoja.
- `tests/google-ratings.test.js` ja `tests/google-place-discovery.test.mjs`: keskeisten turvarajojen ja lataustilojen testit.

## Selainadapterin sopimus

Paikalliset CSS- ja JavaScript-tiedostot on liitetty index.html:ään. app.js näyttää latauspainikkeen arvioiden lisätietoikkunassa vain ready-tilassa. Tallenna controller sivun eliniäksi; uuden controllerin luominen jokaisella klikkauksella ei ole tarpeen.

```js
const googleRatings = await SiivousGoogleRatings.load(
  'integrations/google-ratings.config.json'
);

// Ei ota yhteyttä Googleen. Soveltuu painikkeen näyttämisen tarkistamiseen.
const readiness = googleRatings.status(company.id, { city: selectedCity });

// Kutsu käyttäjän painaessa arvioiden latauspainiketta. Container on olemassa oleva DOM-elementti.
if (readiness.status === 'ready') {
  const result = await googleRatings.mount(container, company.id, {
    city: selectedCity
  });
}
```

Valmiustilat ovat `disabled`, `missing_key`, `origin_not_allowed`, `unknown_company`, `unverified_place`, `invalid_config` ja `ready`. `mount` palauttaa lisäksi `loaded`, `error`, `timeout` tai `cancelled`. `loaded` tarkoittaa Googlen komponentin valmistumista; se ei vahvista asiakkaan ostaneen palvelua eikä takaa, että kyseisellä profiililla on arvioita.

Jos valittu kaupunki eroaa yhdistetyn profiilin kaupungista, lisätiedoissa näytetään toimipisteen nimi ja täsmennys. Arvoa ei muuteta valitun kaupungin tai ketjun yhteisarvosanaksi. Kortin aiempi yrityksen ilmoittama tieto säilyy erillisenä. Virhettä tai puuttuvaa tietoa ei muuteta nollatähdeksi.

## Käyttöönotto

1. Valitse palvelun omistajan Google Cloud -projekti ja liitä sille asianmukainen laskutus. Ota käyttöön **Places UI Kit API** ja tarvittava Maps JavaScript -lataus. Tässä työssä näitä toimia ei ole tehty. [Googlen aloitusohje](https://developers.google.com/maps/documentation/javascript/places-ui-kit/get-started)
2. Luo erillinen **selainsovelluksen** avain. Rajoita se tämän sivuston todellisiin HTTP-viittaajiin (nyt `https://henkkaha.github.io/*`) ja tarvittaviin Maps JavaScript / Places UI Kit -palveluihin. Aseta käyttökiintiöt ja kustannushälytykset. Selainavain näkyy vierailijan selaimessa; rajaukset ovat siksi välttämättömät. Älä käytä tässä palvelinavainta tai palvelutilin tunnusta. [Avainten turvallisuus](https://developers.google.com/maps/api-security-best-practices)
3. Varmista kunkin yrityksen ja toimipisteen suhde tunnisteeseen. Ametron tunniste on yhdistetty yrityksen oman sivun Google-linkistä, ja tämä peruste on kirjattu asetuksiin. Kahdeksan muuta ovat **ehdokkaita**, eivät vielä varmennettuja yhdistämisiä. `mappingVerified: false` estää niille tehdyn Google-pyynnön. Kirjaa tarkistettu lähde ja päivä, kun yhdistäminen on tehty. Älä hyväksy hakutulosten ensimmäistä riviä automaattisesti.
4. Aseta selaimen rajoitettu avain asetuksen `browserApiKey`-kenttään ja `enabled` arvoon `true` hallitussa julkaisussa. Lisää uusi toimialue `allowedOrigins`-listaan vasta sen käyttöönoton yhteydessä. Palvelinavaimet säilyvät aina ympäristömuuttujissa eivätkä kuulu tähän tiedostoon.
5. Päivitä julkiset käyttöehdot ja tietosuojatiedot Google-sisällön käyttöä vastaaviksi, ja pidä Google Mapsin lähdemerkintä sekä tarvittavat linkit näkyvissä. Näyttö käynnistyy vasta käyttäjän painaessa Google-arvioiden latauspainiketta. Älä väitä, ettei sivu tämän käyttöönoton jälkeen koskaan ota yhteyttä Googleen.
6. Testaa oikealla avaimella yksi yhdistetty profiili, Google-virhetila, mobiilileveys ja toimipisteen nimi. Laajenna varmennettuihin muihin yrityksiin tämän jälkeen.

## Tunniste-ehdokkaiden virallinen haku

Ylläpitotyökalu hakee pyynnöstä enintään viisi **place ID** -ehdokasta yhdelle nimelle ja kaupungille. Se käyttää `Text Search (New)` -rajapintaa kenttärajauksella `places.id`. Se ei hae nimiä, osoitteita, arvosanoja tai arvostelutekstejä Googlelta, valitse ehdokasta, muokkaa asetuksia eikä jatka sivutusta. Nimi tulee sivuston omasta yritystiedosta. [Text Search -rajapinta](https://developers.google.com/maps/documentation/places/web-service/text-search)

```sh
# Nykyiset ehdokkaat; ei verkkopyyntöä.
node integrations/find-google-place-ids.mjs --list

# Näyttää yhden pyynnön suunnitelman; ei verkkopyyntöä.
node integrations/find-google-place-ids.mjs --company freska --city Helsinki

# Suorittaa yhden pyynnön, jos erillinen palvelinavain on annettu ympäristössä.
node integrations/find-google-place-ids.mjs --company freska --city Helsinki --search
```

Viimeinen komento tarvitsee `GOOGLE_PLACES_SERVER_API_KEY`-ympäristömuuttujan sekä Places API (New) -oikeuden. Syötä avain salaisuudenhallinnan kautta. Älä kirjoita sitä komentoriville, lokiin, selainasetukseen tai git-tiedostoon. Ohjelma pysähtyy puuttuvaan avaimeen, virheeseen tai kiintiörajaan; automaattisia uusintayrityksiä ei ole. Tunnisteiden oikea yritys ja toimipiste tarkistetaan erikseen yrityksen lähteistä ja Googlen virallisessa näkymässä.

## Tiedon säilytys ja rajat

Toteutus ei tallenna arvosanoja tai arvostelutekstejä GitHubiin, tietokantaan, selaintallennukseen tai palveluvälimuistiin. Tunnisteille on Googlen dokumentoima tallennuspoikkeus. Arvostelutekstien ja kirjoittajien henkilötietojen tuontia ei toteuteta. Google-sisältöä ei käytetä sivuston oman yhdistelmäpisteen laskemiseen. [Tallennus- ja lähdemerkintäohje](https://developers.google.com/maps/documentation/places/web-service/policies)

Paikalliset testit:

```sh
node --test tests/google-ratings.test.js tests/google-place-discovery.test.mjs
```

Todellisen avaimen ja käyttöönoton puuttuessa näiden testien onnistuminen ei ole väite siitä, että Googlen arvosteluluvut olisi jo saatu sivustolle.

## Projektikohtainen käyttöönotto valmisteltu

Kohde on `siivouspalvelut-517219`. [Omistajan alkuvaltuutus](google-cloud-authorization.md) yhdistää rajatun GitHub-työnkulun avaimettomaan Google-palvelutiliin. Valmistelun tila on `config/google-cloud.json`-tiedostossa. Providerin puuttuessa työnkulku ei ota yhteyttä Googleen.

Varsinaisen selainavaimen palvelurajaukset ovat `maps-backend.googleapis.com` ja `placewidgets.googleapis.com`. Rajattu selainavain toimitetaan tarkistettavassa `google-ratings.disabled.json`-artefaktissa; käyttöoikeustiedostoja ei sisällytetä artefaktiin. Julkista sivustoa ei muuteta tällä automaatiolla.

Places UI Kit Query -palvelun 10 000 maksutonta kuukausipyyntöä ei ole kova kulutuskatto. Omistajan valtuutus, kustannusseuranta ja oikea Google-komponentin testi ovat erillisiä vaiheita.
