# SIIVOUSPALVELUT.FI

Siivousyritysten haku ja vertailu. Julkaistu sivusto: https://henkkaha.github.io/siivouspalvelut/

GitHub: https://github.com/henkkaha/siivouspalvelut

## Toteutettu

- Vaalea pinkki, valkoinen ja hiilenharmaa; responsiivinen käyttöliittymä ja kuvitteelliset AI-brändikasvot.
- Valkoiset, tiiviit yrityskortit vaalealla harmaanpinkillä pohjalla. Kortissa nimi, hinta ja Google-luvut; hinnaston ehdot, lähteet ja avoimuuden arviointi avautuvat tarkemmista tiedoista.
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

## Hintojen tulkinta

Tiedot tarkistettu 9.12.2026. Hinnat esitetään ennen kotitalousvähennystä. Hintapuntari kuvaa vain tässä palvelussa olevia lähteistettyjä hinnastoja, ei koko alueen markkinaa tai toteutuneita kauppahintoja. Käynti-, matka- ja välinelisät eivät sisälly tuntihintamediaaniin. Hinta on aina vahvistettava yritykseltä.

Esimerkki Espoosta, kotisiivous joka toinen viikko: Ametro50,50; Helgi55; Lempi56; Freska alk.56,90 €/h. Tämän neljän hinnaston mediaani55,50 €/h. Kuukausipakettia, eri siivoustiheyttä, verotonta B2B-hintaa tai epäselvää hinnastoa ei muunneta vertailukelpoiseksi luvuksi. Yli120päivää sitten tarkistettu hinnasto poistuu hintapuntarin aineistosta, kunnes se tarkistetaan uudelleen.

## Tekninen rakenne

- index.html / styles.css / app.js: käyttöliittymä.
- compare-engine.js: puhdas hinnanvalinta-, mediaani-, tietojen avoimuus- ja lähdealkuperälogiikka. Sama moduuli toimii selaimessa ja Node-testissä.
- data/companies.json: julkaistavat tiedot lähteineen.
- data/sources.md / METHODOLOGY.md: tietolähteet ja laskennan rajaukset.
- tests/compare-engine.test.js: olennaiset laskenta- ja alkuperärajaukset.

## Kehitys

```bash
python -m http.server 8080
node --test tests/compare-engine.test.js
```

Avaa http://localhost:8080. JSON haetaan HTTP:n kautta. Ei asennettavia runtime-riippuvuuksia eikä selaimessa olevia salaisia avaimia.

## Julkaisu

GitHub Pages julkaisee main-haaran juuren automaattisesti. .nojekyll ohittaa Jekyllin. Muutettujen CSS- ja JavaScript-tiedostojen URL-kyselyversion tiiviste päivitetään index.html:ään, jotta selain ei yhdistä eri versioita.

Omaa siivouspalvelut.fi-verkkotunnusta ei ole vielä liitetty. CNAME-tiedostoa ei ole.

## Palvelut ja yksityisyys

Tarjouspyyntö avaa asiakkaan sähköpostiohjelman; asiakas lähettää itse. Palvelinlähetys, yritystunnukset, 50€/vuosi-maksaminen ja omien arvioiden keräys eivät ole vielä käytössä. Puuttuvaa lähetys- tai maksutoimintoa ei esitetä onnistuneena.

Ei analytiikkaseurantaa, markkinointievästeitä tai tarjouspyyntöjen tallennusta. Hakukriteereissä ei käytetä yhteystietoja. Ulkoisilla yritys- ja Google-sivuilla on omat käytäntönsä. GitHub-palautteet ovat julkisia; sinne ei pidä kirjoittaa asiakastietoja.
