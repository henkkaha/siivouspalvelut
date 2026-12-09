# Google Cloudin alkuvaltuutus

Tämä käyttöönotto koskee vain projektia **`siivouspalvelut-517219`** ja repositoriota **`henkkaha/siivouspalvelut`**. Koodi on valmisteltu, mutta Google-puolen valtuutusta ei ole tehty ennen kuin omistaja suorittaa sen omassa Google Cloud Shell -istunnossaan.

## Omistajan yksi käyttöönotto

1. Avaa tavallinen [Google Cloud Shell](https://shell.cloud.google.com/) sillä Google-tilillä, joka omistaa projektin. Projektin laskutuksen pitää olla aktiivinen.
2. Suorita keskustelussa annettu, tiettyyn Git-commitiin lukittu lataus- ja käynnistyskomento. Komento lataa tämän repositorion `scripts/bootstrap-google-cloud.sh`-tiedoston luettavaksi ennen suorittamista. Pelkällä projektitunnuksella ei vielä anneta käyttöoikeuksia.
3. Google voi näyttää **Authorize Cloud Shell** -pyynnön. Se valtuuttaa tämän Cloud Shell -istunnon käyttämään omaa Google-tunnistautumistasi. Skripti näyttää tämän jälkeen alla kuvatun tarkan suunnitelman. Hyväksy kirjoittamalla **`VALTUUTA siivouspalvelut-517219`**.
4. Onnistuneen lopputarkistuksen jälkeen ohjelma tulostaa yhden julkisen `projects/…/providers/github-main`-rivin. Lähetä se keskusteluun. Se on resurssitunnus, ei salasana tai avain. Lopullinen palvelujen, selainavaimen ja sivuston käyttöönotto tehdään erillisellä GitHub-ajolla.

Älä käytä `cloudshell_git_repo`-automaattikloonauslinkkiä valtuutusvaiheessa. Tavallinen Cloud Shell on tämän käyttöönoton tarkoitettu ympäristö. Skripti tarvitsee vuorovaikutteisen päätteen eikä hyväksy automaattista `--yes`-lippua tai `curl | bash` -putkea.

[Googlen Cloud Shell -valtuutuksen kuvaus](https://docs.cloud.google.com/shell/docs/auth)

## Mitä hyväksyntä tekee

Skripti tarkistaa projektin tunnuksen, aktiivisen tilan ja laskutuksen. Se ei luo laskutustiliä, liitä laskutustiliä tai muuta laskutustietoja. Cloud Shellissä käytetään omistajan normaalia Google-valtuutusta; salasanoja tai pitkäikäisiä tunnuksia ei kopioida GitHubiin tai keskusteluun.

Skripti ottaa käyttöön puuttuvat tekniset riippuvuudet:

- `serviceusage.googleapis.com`
- `cloudresourcemanager.googleapis.com`
- `iam.googleapis.com`
- `iamcredentials.googleapis.com`
- `sts.googleapis.com`
- `apikeys.googleapis.com`

Se perustaa erillisen Workload Identity -poolin `siivouspalvelut-github`, providerin `github-main` ja avaimettoman palvelutilin:

```text
siivouspalvelut-github@siivouspalvelut-517219.iam.gserviceaccount.com
```

Palvelutilille annetaan vain tämän projektin kaksi roolia:

| Rooli | Valtuutettu toiminta |
|---|---|
| `roles/serviceusage.serviceUsageAdmin` | Projektin API-palvelujen ja niiden käytön asetusten hallinta |
| `roles/serviceusage.apiKeysAdmin` | Projektin API-avainten luonti, lukeminen, rajoittaminen ja hallinta |

Nämä roolit koskevat kaikkia kyseisen projektin API-palveluja ja API-avaimia. Projektin on siksi tarkoitus palvella vain Siivouspalvelut.fi:tä. Palvelutilille ei anneta projektin Owner/Editor-roolia, IAM-käyttöoikeuksien hallintaa tai laskutustilin hallintaa.

GitHubin tunniste saa palvelutiliin ainoastaan `roles/iam.workloadIdentityUser`-oikeuden. Palvelutilille ei luoda ladattavaa JSON-avainta eikä yleistä Token Creator -roolia.

GitHub-tunnuksen on täytettävä **kaikki** seuraavat ehdot:

| Rajaus | Sallittu arvo |
|---|---|
| Repositorion pysyvä numero | `1490247816` |
| Omistajan pysyvä numero | `312113495` |
| Haara | `refs/heads/main` |
| Työnkulku | `henkkaha/siivouspalvelut/.github/workflows/google-cloud-setup.yml@refs/heads/main` |
| Tapahtuma | `push` tai `workflow_dispatch` |

Repositorion lukeminen tai haarukan tekeminen ei anna Google-oikeuksia. Päähaaraa ja sallittua työnkulkua muuttamaan oikeutetut henkilöt voivat muuttaa Googlessa ajettavaa automaatiota. Valtuutus on pysyvä, kunnes se perutaan; kunkin ajon Google-tunnus on lyhytikäinen.

[Googlen GitHub-valtuutuksen ohje](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines) · [API Keys -roolit](https://docs.cloud.google.com/api-keys/docs/access-control) · [Service Usage -roolit](https://docs.cloud.google.com/iam/docs/roles-permissions/serviceusage)

## Turvallinen uusinta ja tarkistus

Sama tiedosto voidaan suorittaa uudelleen. Täsmälleen odotetut resurssit ja oikeudet säilytetään; vain puuttuvat osat lisätään hyväksynnän jälkeen. Skripti keskeyttää, jos esimerkiksi:

- samanniminen pooli, provider tai palvelutili on estetty tai sen omistusmerkintä poikkeaa;
- poolissa on toinen provider tai providerin GitHub-rajaus poikkeaa;
- palvelutilillä on ladattavia käyttäjän hallinnoimia avaimia;
- palvelutilillä tai poolilla on odottamaton projektikohtainen oikeus;
- palvelutiliä voi käyttää myös muu kuin tässä määritelty GitHub-principal;
- laskutus ei ole aktiivinen tai jokin Google-komento epäonnistuu.

Skripti ei poista tai korvaa ristiriitaista resurssia, laajenna valmiita oikeuksia hiljaisesti, vaihda gcloudin oletusprojektia tai toista epäonnistuneita komentoja automaattisesti. Osittain onnistuneet muutokset jäävät näkyviin tarkistettaviksi. Tarkistus kattaa tämän projektin ja nimetyn palvelutilin omat IAM-sidokset; organisaatiosta tai kansiosta periytyvät käyttöoikeudet kuuluvat omistajan hallintaan.

Jos tiedosto on nykyisessä hakemistossa:

```sh
# Vain luku; näyttää projektikohtaisen suunnitelman.
bash bootstrap-google-cloud.sh --plan

# Vain luku; onnistuu vain, kun alkuvaltuutus on kokonaan valmis.
bash bootstrap-google-cloud.sh --check
```

## Valtuutuksen peruuttaminen

Omistaja voi estää uudet GitHub-valtuutukset poistamatta resursseja:

```sh
gcloud iam workload-identity-pools providers update-oidc github-main \
  --project=siivouspalvelut-517219 \
  --location=global \
  --workload-identity-pool=siivouspalvelut-github \
  --disabled
```

Estäminen pysäyttää uusien valtuutusten saamisen. Aiemmin myönnetty lyhytikäinen tunnus voi toimia voimassaolonsa loppuun. Jo julkaistu selainavain on erillinen: providerin estäminen ei poista sitä eikä sammuta jo käyttöönotettua Google-arvioiden näkymää.

[Poolien ja providerien hallinta](https://docs.cloud.google.com/iam/docs/manage-workload-identity-pools-providers)

## Mikä jää seuraavaan vaiheeseen

Tämä skripti ei vielä aktivoi Google-arvioita sivustolla, luo selainavainta, tee Places-hakuja tai määritä maksullisia tilauksia. GitHub-ajossa tarkistetaan rajattu selainavain ja tuotetaan tarkistettava tulos ennen julkaisua. Googlen maksuttomat käyttökiintiöt ja käyttöperusteinen hinnoittelu ovat erillinen asia: alkuvaltuutus ei ole kustannuskatto.

Lähdekoodi ja paikalliset tarkistukset eivät vahvista, että käyttäjän Google-tilillä suoritettu käyttöönotto olisi onnistunut. Todellinen tila varmistuu skriptin lopputarkistuksesta ja sitä seuraavasta GitHub-ajosta.
