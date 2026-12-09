# SIIVOUSPALVELUT.FI

Siivousyritysten haku ja vertailu. Julkaistu sivusto: https://henkkaha.github.io/siivouspalvelut/

GitHub: https://github.com/henkkaha/siivouspalvelut

## Toteutettu

- Vaalea pinkki, valkoinen ja hiilenharmaa; responsiivinen käyttöliittymä ja kuvitteelliset AI-brändikasvot.
- Valkoiset, tiiviit yrityskortit vaalealla harmaanpinkillä pohjalla. Kortissa nimi, hinta ja Google-luvut; hinnaston ehdot, lähteet ja avoimuuden arviointi avautuvat tarkemmista tiedoista.
- Kolme yrityksen taustatietoa: liikevaihdon kokoluokka kolmella palkilla, kannattavuusluokka ja perustamis- tai rekisteröintivuosi. Tilikausi, oikea yhtiö/Y-tunnus, luvut, laskenta ja lähteet avautuvat yhdellä painalluksella.
- Palvelu-, kaupunki- ja nimihaku sekä näppäimistöllä toimiva kaupunkien ehdotusvalikko.
- Säännöllisen ja kertasiivouksen erottelu; säännöllisen siivouksen tiheys vaikuttaa hintaan.
- Yhdeksän yritystä, 47 kaupunkia, 43 palvelu-/alue-/tiheyskohtaista hintariviä ja 63 lähteistettyä tietohavaintoa.
- Hintapuntari: saman kaupungin, palvelun ja tiheyden julkisten verollisten tuntihintojen mediaani ja vaihteluväli, vähintään kolme yritystä. Jokainen havainto ja laskentaperuste on avattavissa.
- Erilliset tiedot tuntihinnasta, käynti- ja matkakuluista, minimiveloituksesta sekä välineistä. Alkaen-hinnat merkitään.
- Seitsemään tarkistettavaan kohtaan perustuva tietojen avoimuuspisteytys. Se ei ole siivoustyön laatuarvosana.
- Google-arvioiden lähdelinkit. Numeerinen arvosana näytetään vain todennetulla alkuperällä; yrityksen itse ilmoittama tieto merkitään erikseen eikä vaikuta järjestykseen.
- Enintään kolmen yrityksen rinnakkaisvertailu; suora puhelin-/verkkosivuyhteys sekä tarjouspyynnön valmistelu omaan sähköpostiohjelmaan.

## Arvioiden tämänhetkinen tila

Google Maps esti suoran automaattisen tarkistuksen. Tuntemattoman lähteen paikkahaun arvosanoja ei julkaista Google-arvioina. Ametron oma etusivu näytti tarkistettaessa Google-widgetissä 4,7/5 ja 287 arviota: tämä on merkitty yrityksen ilmoittamaksi, ei riippumattomasti varmennetuksi. Muille on lähdelinkki, ei keksittyjä lukuja. Google-arvioiden tekstejä tai arvioijien henkilötietoja ei kopioida.

Kaikkien yhdeksän yrityksen viralliset arviointilähteet tarkistettiin uudelleen. Koti Puhtaaksin 4,8 / yli 1 800 on säilytetty erillisenä yrityksen omana yhteenvetona; sitä ei julkaista Google-kortin numerona, koska koontilause ei yksilöi lähteitä tai toimipisteitä. Muut löydetyt omat asiakaskyselyt ja sekoitetut arviointipalveluiden koonnit pidetään myös erillään. Yrityskohtainen tarkistus: [data/review-audit.md](data/review-audit.md).

Palvelu ei vielä vastaanota omia asiakasarvioita. Jatkossa ne pidetään erillään ulkoisista arvioista ja niiden varmennustaso kerrotaan. Katso ROADMAP.md.

## Talous- ja taustatiedot

Yhdeksän yrityksen lähteistetyt taloustiedot on lisätty. Kokoluokka käyttää 12 kuukauden liikevaihtoa: pieni alle 1 M€, keskisuuri 1–alle 10 M€, suuri vähintään 10 M€. Kannattavuus käyttää samasta tilikaudesta laskettua liikevoittoa / liikevaihtoa: tappiollinen alle 0 %, kannattava yli 0–10 %, todella kannattava yli 10 %. Tarkka nollatulos nimetään erikseen. Nämä ovat palvelun omia luokkia, eivät toimialan keskiarvoja.

Kotiringin ketjuyhtiön lukuja ei siirretä paikalliselle yrittäjälle. Siskon Siivouksen poikkeavaa jaksoa ei vuositasoiteta kokoluokaksi. Brändihistoria ja nykyisen Y-tunnuksen ikä erotetaan. Kaikkien tietojen lähteet ja rajaukset: [data/financial-sources.md](data/financial-sources.md).

## Google-yhteyden koodi

Googlen Places UI Kit -adapteri ja virallinen tunnistehaku on toteutettu. Sivusto näyttää Google-elementin latauspainikkeen arvioiden tietoikkunassa vain, kun yhteys on aktivoitu ja oikea toimipiste on yhdistetty. Googleen ei muodosteta yhteyttä ilman käyttäjän latauspainallusta.

**Yhteys on toistaiseksi pois päältä:** todellista avainta/laskutusta ei ole otettu käyttöön. Uusi Google Maps Platform -projekti tarvitaan. Arvosanoja ei kopioida Googlen komponentista gitiin, omaan tähtiriviin tai pisteytykseen. [Käyttöönotto ja testien rajat](docs/google-ratings.md).

## Hintojen tulkinta

Tiedot tarkistettu 9.12.2026. Hinnat esitetään ennen kotitalousvähennystä. Hintapuntari kuvaa vain tässä palvelussa olevia lähteistettyjä hinnastoja, ei koko alueen markkinaa tai toteutuneita kauppahintoja. Käynti-, matka- ja välinelisät eivät sisälly tuntihintamediaaniin. Hinta on aina vahvistettava yritykseltä.

Esimerkki Espoosta, kotisiivous joka toinen viikko: Ametro50,50; Helgi55; Lempi56; Freska alk.56,90 €/h. Tämän neljän hinnaston mediaani55,50 €/h. Kuukausipakettia, eri siivoustiheyttä, verotonta B2B-hintaa tai epäselvää hinnastoa ei muunneta vertailukelpoiseksi luvuksi. Yli120päivää sitten tarkistettu hinnasto poistuu hintapuntarin aineistosta, kunnes se tarkistetaan uudelleen.

## Tekninen rakenne

- index.html / styles.css / app.js: käyttöliittymä.
- compare-engine.js: puhdas hinnanvalinta-, mediaani-, tietojen avoimuus- ja lähdealkuperä- ja yrityksen taustaluokittelun logiikka. Sama moduuli toimii selaimessa ja Node-testissä.
- data/companies.json: julkaistavat tiedot lähteineen.
- data/sources.md / METHODOLOGY.md: tietolähteet ja laskennan rajaukset.
- tests/: hinnat, lähdealkuperä, yritysluokkien rajat, Google-elementin lataustilat ja virallinen tunnistehaku.

## Kehitys

```bash
python -m http.server 8080
node --test tests/*.test.js tests/*.test.mjs
```

Avaa http://localhost:8080. JSON haetaan HTTP:n kautta. Ei asennettavia runtime-riippuvuuksia. Google-yhteyden mahdollinen selainavain on erikseen rajattu julkinen SDK-tunniste; palvelinavainta ei tallenneta sivustolle.

## Julkaisu

GitHub Pages julkaisee main-haaran juuren automaattisesti. .nojekyll ohittaa Jekyllin. Muutettujen CSS- ja JavaScript-tiedostojen URL-kyselyversion tiiviste päivitetään index.html:ään, jotta selain ei yhdistä eri versioita.

Omaa siivouspalvelut.fi-verkkotunnusta ei ole vielä liitetty. CNAME-tiedostoa ei ole.

## Palvelut ja yksityisyys

Tarjouspyyntö avaa asiakkaan sähköpostiohjelman; asiakas lähettää itse. Palvelinlähetys, yritystunnukset, 50€/vuosi-maksaminen ja omien arvioiden keräys eivät ole vielä käytössä. Puuttuvaa lähetys- tai maksutoimintoa ei esitetä onnistuneena.

Ei analytiikkaseurantaa, markkinointievästeitä tai tarjouspyyntöjen tallennusta. Hakukriteereissä ei käytetä yhteystietoja. Ulkoisilla yritys- ja Google-sivuilla on omat käytäntönsä. GitHub-palautteet ovat julkisia; sinne ei pidä kirjoittaa asiakastietoja.

## Google Cloudin alkuvaltuutus

Projektin `siivouspalvelut-517219` GitHub-valtuutus on valmisteltu, mutta Google-puolen hyväksyntä ja oikea yhteystesti ovat vielä tekemättä. Omistaja käynnistää kerran tarkistettavan [alkuvaltuutuksen](docs/google-cloud-authorization.md). Se rajaa avaimettoman palvelutilin käytön tämän repositorion päähaaran nimettyyn työnkulkuun.

`Google Cloud setup` tarkistaa julkisen `config/google-cloud.json`-asetuksen. Tyhjä provider estää kaikki Google-kutsut. Valtuutuksen jälkeen `inspect` vain lukee tilan; `configure` ottaa käyttöön Maps JavaScriptin ja Places UI Kitin sekä luo valmiiksi sivustoon ja näihin API-palveluihin rajatun selainavaimen. Tulos on erillinen artefakti, jonka Google-näyttö on pois päältä. Sivuston aktivointi tehdään tarkistuksen jälkeen erillisenä julkaisuna.

Paikalliset valtuutusrajatarkistukset: `python -m unittest discover -s tests -p test_google_cloud_setup.py` ja `python tests/google-cloud-bootstrap-checks.py`. Nämä eivät ota yhteyttä Googleen.
