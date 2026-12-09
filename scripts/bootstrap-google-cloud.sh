#!/usr/bin/env bash
# Reviewed, project-specific bootstrap. Run in Google Cloud Shell as the project owner.
# No credentials are exported. No IAM/API mutation happens before the typed approval.
set -euo pipefail
umask 077

readonly PROJECT_ID='siivouspalvelut-517219'
readonly REPOSITORY='henkkaha/siivouspalvelut'
readonly REPOSITORY_ID='1490247816'
readonly OWNER_ID='312113495'
readonly POOL_ID='siivouspalvelut-github'
readonly PROVIDER_ID='github-main'
readonly SERVICE_ACCOUNT_ID='siivouspalvelut-github'
readonly SERVICE_ACCOUNT_EMAIL="${SERVICE_ACCOUNT_ID}@${PROJECT_ID}.iam.gserviceaccount.com"
readonly SERVICE_ACCOUNT_DESCRIPTION='Siivouspalvelut.fi GitHub delegation v1; keyless; repository 1490247816; owner 312113495.'
readonly WORKFLOW_REF='henkkaha/siivouspalvelut/.github/workflows/google-cloud-setup.yml@refs/heads/main'
readonly POOL_DESCRIPTION='Siivouspalvelut.fi GitHub delegation v1; repository 1490247816; owner 312113495.'
readonly PROVIDER_DESCRIPTION='Siivouspalvelut.fi Google setup only; main branch; repository 1490247816.'
readonly ATTRIBUTE_MAPPING='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.repository_owner_id=assertion.repository_owner_id,attribute.ref=assertion.ref,attribute.workflow_ref=assertion.workflow_ref,attribute.event_name=assertion.event_name'
readonly ATTRIBUTE_CONDITION="assertion.repository_id == '${REPOSITORY_ID}' && assertion.repository_owner_id == '${OWNER_ID}' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '${WORKFLOW_REF}' && assertion.event_name in ['push', 'workflow_dispatch']"
readonly -a REQUIRED_APIS=(
  serviceusage.googleapis.com cloudresourcemanager.googleapis.com
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com apikeys.googleapis.com
)
readonly -a REQUIRED_ROLES=(
  roles/serviceusage.serviceUsageAdmin roles/serviceusage.apiKeysAdmin
)

usage() {
  cat <<'HELP'
Siivouspalvelut.fi – Google Cloudin alkuvaltuutus

  bash scripts/bootstrap-google-cloud.sh          Suunnitelma ja kirjallinen hyväksyntä
  bash scripts/bootstrap-google-cloud.sh --plan   Vain luku; näyttää suunnitelman
  bash scripts/bootstrap-google-cloud.sh --check  Vain luku; tarkistaa valmiuden
  bash scripts/bootstrap-google-cloud.sh --apply  Sama kuin oletusajo; hyväksyntä vaaditaan

Kohde on kiinteästi siivouspalvelut-517219. Ohjelma ei vaihda gcloudin
oletusprojektia, luo laskutustiliä tai lataa tunnuksia. Suorita Cloud Shellissä
projektin omistajana. Google voi pyytää valtuuttamaan nykyisen Cloud Shell -istunnon.
HELP
}

mode='apply'
if (($# > 1)); then usage >&2; exit 2; fi
case "${1:-}" in
  '') ;;
  --apply) ;;
  --plan) mode='plan' ;;
  --check) mode='check' ;;
  --help|-h) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

fail() { printf 'Keskeytetty: %s\n' "$*" >&2; exit 1; }
for executable in gcloud python3 mktemp; do
  command -v "$executable" >/dev/null 2>&1 || fail "${executable} puuttuu. Käytä Google Cloud Shelliä."
done

TASK_TMP="$(mktemp -d "${TMPDIR:-/tmp}/siivous-gcp.XXXXXXXX")"
readonly TASK_TMP
cleanup() { rm -rf -- "$TASK_TMP"; }
trap cleanup EXIT
trap 'printf "Keskeytetty. Jo tehdyt muutokset säilyvät; lue tarkistus- ja peruutusohje.\n" >&2; exit 130' INT TERM
trap 'printf "Komento epäonnistui rivillä %s. Automaattista uusintaa ei tehdä.\n" "$LINENO" >&2' ERR

# Explicit project arguments keep the owner's current gcloud configuration intact.
# No --log-http, token commands, login commands, service-account keys, or upload calls.
gc() { gcloud "$@" --project="$PROJECT_ID" --quiet; }

printf 'Tarkistetaan projekti %s ja laskutuksen tila.\n' "$PROJECT_ID"
gc projects describe "$PROJECT_ID" --format=json >"$TASK_TMP/project.json"
PROJECT_NUMBER="$(python3 - "$TASK_TMP/project.json" "$PROJECT_ID" <<'PY'
import json, sys
p=json.load(open(sys.argv[1]))
if p.get('projectId') != sys.argv[2] or p.get('lifecycleState') != 'ACTIVE':
    sys.exit('Projektitunnus tai projektin aktiivinen tila ei vastaa odotettua.')
number=str(p.get('projectNumber', ''))
if not number.isdigit():
    sys.exit('Projektin numero puuttuu; keskeytetään.')
print(number)
PY
)"
readonly PROJECT_NUMBER
readonly POOL_RESOURCE="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}"
readonly PROVIDER_RESOURCE="${POOL_RESOURCE}/providers/${PROVIDER_ID}"
readonly PRINCIPAL="principalSet://iam.googleapis.com/${POOL_RESOURCE}/attribute.repository_id/${REPOSITORY_ID}"

gc billing projects describe "$PROJECT_ID" --format=json >"$TASK_TMP/billing.json"
python3 - "$TASK_TMP/billing.json" "$PROJECT_ID" <<'PY'
import json, sys
p=json.load(open(sys.argv[1]))
if p.get('projectId') != sys.argv[2] or p.get('billingEnabled') is not True:
    sys.exit('Projektin laskutus ei ole aktiivinen. Omistajan pitää liittää aktiivinen laskutus Googlessa. Laskutukseen ei tehty muutoksia.')
PY

read_state() {
  gc services list --enabled --format=json >"$TASK_TMP/services.json"
  gc projects get-iam-policy "$PROJECT_ID" --format=json >"$TASK_TMP/policy.json"
  local iam_enabled
  iam_enabled="$(python3 - "$TASK_TMP/services.json" <<'PY'
import json, sys
rows=json.load(open(sys.argv[1]))
print('yes' if any(r.get('config',{}).get('name') == 'iam.googleapis.com' for r in rows) else 'no')
PY
)"
  if [[ "$iam_enabled" == 'yes' ]]; then
    gc iam service-accounts list --format=json >"$TASK_TMP/accounts.json"
    local account_exists
    account_exists="$(python3 - "$TASK_TMP/accounts.json" "$SERVICE_ACCOUNT_EMAIL" <<'PY'
import json, sys
print('yes' if any(r.get('email') == sys.argv[2] for r in json.load(open(sys.argv[1]))) else 'no')
PY
)"
    if [[ "$account_exists" == 'yes' ]]; then
      gc iam service-accounts get-iam-policy "$SERVICE_ACCOUNT_EMAIL" --format=json >"$TASK_TMP/account-policy.json"
      gc iam service-accounts keys list --iam-account="$SERVICE_ACCOUNT_EMAIL" --managed-by=user --format=json >"$TASK_TMP/account-keys.json"
    else
      printf '{}\n' >"$TASK_TMP/account-policy.json"
      printf '[]\n' >"$TASK_TMP/account-keys.json"
    fi
    gc iam workload-identity-pools list --location=global --show-deleted --format=json >"$TASK_TMP/pools.json"
    local pool_exists
    pool_exists="$(python3 - "$TASK_TMP/pools.json" "$POOL_RESOURCE" <<'PY'
import json, sys
print('yes' if any(r.get('name') == sys.argv[2] for r in json.load(open(sys.argv[1]))) else 'no')
PY
)"
    if [[ "$pool_exists" == 'yes' ]]; then
      gc iam workload-identity-pools providers list --location=global \
        --workload-identity-pool="$POOL_ID" --show-deleted --format=json >"$TASK_TMP/providers.json"
    else
      printf '[]\n' >"$TASK_TMP/providers.json"
    fi
  else
    # Do not call a disabled API during a read-only plan/check; gcloud must not
    # offer automatic API activation. The IAM inventory is checked after consent.
    printf '[]\n' >"$TASK_TMP/pools.json"
    printf '[]\n' >"$TASK_TMP/providers.json"
    printf '[]\n' >"$TASK_TMP/accounts.json"
    printf '{}\n' >"$TASK_TMP/account-policy.json"
    printf '[]\n' >"$TASK_TMP/account-keys.json"
  fi
}

validate_state() {
  python3 - "$TASK_TMP" "$POOL_RESOURCE" "$PROVIDER_RESOURCE" "$PRINCIPAL" \
    "$POOL_DESCRIPTION" "$PROVIDER_DESCRIPTION" "$ATTRIBUTE_MAPPING" "$ATTRIBUTE_CONDITION" \
    "${REQUIRED_APIS[*]}" "${REQUIRED_ROLES[*]}" "$SERVICE_ACCOUNT_EMAIL" "$SERVICE_ACCOUNT_DESCRIPTION" <<'PY'
import json, pathlib, sys
(folder,pool_name,provider_name,principal,pool_desc,provider_desc,mapping_text,condition,apis_text,roles_text,sa_email,sa_desc)=sys.argv[1:]
folder=pathlib.Path(folder)
load=lambda name: json.loads((folder/name).read_text())
apis=apis_text.split(); roles=roles_text.split()
enabled={r.get('config',{}).get('name') for r in load('services.json')}
missing_apis=[a for a in apis if a not in enabled]
pools=[p for p in load('pools.json') if p.get('name') == pool_name]
if len(pools)>1:
    sys.exit('Useita samannimisiä valtuutuspooleja; ei muutoksia.')
if pools:
    p=pools[0]
    if p.get('state') != 'ACTIVE' or p.get('disabled',False) or p.get('description') != pool_desc:
        sys.exit('Samanniminen pooli on poistettu, estetty tai sen omistusmerkintä poikkeaa. Ei korvata olemassa olevaa valtuutusta.')
    if p.get('inlineCertificateIssuanceConfig') or p.get('inlineTrustConfig'):
        sys.exit('Poolissa on odottamatonta luottamuskonfiguraatiota. Ei muutoksia.')
providers=load('providers.json')
if any(p.get('name') != provider_name for p in providers):
    sys.exit('Valtuutuspoolissa on toinen provider. Eristys ei vastaa suunnitelmaa; ei muutoksia.')
if len(providers)>1:
    sys.exit('Useita providereita; ei muutoksia.')
if providers:
    p=providers[0]; oidc=p.get('oidc',{})
    expected_mapping=dict(piece.split('=',1) for piece in mapping_text.split(','))
    if (p.get('state') != 'ACTIVE' or p.get('disabled',False)
        or p.get('description') != provider_desc
        or p.get('attributeMapping') != expected_mapping
        or p.get('attributeCondition') != condition
        or oidc.get('issuerUri') != 'https://token.actions.githubusercontent.com'
        or oidc.get('allowedAudiences')
        or oidc.get('jwksJson')
        or oidc.get('discoveryUri')
        or p.get('aws') or p.get('saml') or p.get('x509') or p.get('actorProviders')):
        sys.exit('Olemassa olevan providerin turvarajaus poikkeaa suunnitelmasta. Ei muuteta tai laajenneta sitä automaattisesti.')
accounts=[a for a in load('accounts.json') if a.get('email') == sa_email]
if len(accounts)>1:
    sys.exit('Useita samannimisiä palvelutilejä; ei muutoksia.')
if accounts:
    account=accounts[0]
    if account.get('disabled',False) or account.get('description') != sa_desc:
        sys.exit('Palvelutili on estetty tai sen omistusmerkintä poikkeaa; ei muutoksia.')
if load('account-keys.json'):
    sys.exit('Palvelutilillä on ladattavia käyttäjän hallinnoimia avaimia. Avainpohjaista rinnakkaispääsyä ei hyväksytä automaattisesti.')
has_wif_binding=False
for binding in load('account-policy.json').get('bindings',[]):
    if binding.get('role') != 'roles/iam.workloadIdentityUser' or binding.get('condition'):
        sys.exit('Palvelutilin IAM-oikeuksissa on odottamaton rooli tai ehto; ei muutoksia.')
    if binding.get('members') != [principal]:
        sys.exit('Palvelutilin käyttöoikeus on myönnetty myös muulle taholle; ei muutoksia.')
    has_wif_binding=True
present_roles=set()
for binding in load('policy.json').get('bindings',[]):
    for member in binding.get('members',[]):
        if pool_name in member:
            sys.exit('Poolille on suora projektitason IAM-rooli. Tämä toteutus sallii vain rajatun palvelutilin käytön; ei muutoksia.')
        if member != 'serviceAccount:'+sa_email:
            continue
        if binding.get('role') not in roles or binding.get('condition'):
            sys.exit('Palvelutilille on odottamaton projektin IAM-rooli tai ehto. Omistajan tarkistus tarvitaan ennen lisävaltuutusta.')
        present_roles.add(binding['role'])
missing_roles=[role for role in roles if role not in present_roles]
state={'missingApis':missing_apis,'createPool':not pools,'createProvider':not providers,'createServiceAccount':not accounts,'grantServiceAccountAccess':not has_wif_binding,'missingRoles':missing_roles}
(folder/'validated-state.json').write_text(json.dumps(state))
print('Lisättävät API-palvelut: '+(', '.join(missing_apis) or 'ei puuttuvia'))
print('Valtuutuspooli: '+('luodaan' if not pools else 'täsmälleen odotettu'))
print('GitHub-provider: '+('luodaan' if not providers else 'täsmälleen odotettu'))
print('Avaimeton palvelutili: '+('luodaan' if not accounts else 'täsmälleen odotettu'))
print('Rajattu palvelutilin käyttö: '+('valtuutetaan' if not has_wif_binding else 'täsmälleen odotettu'))
print('Lisättävät projektin roolit: '+(', '.join(missing_roles) or 'ei puuttuvia'))
PY
}

read_state
printf '\nSUUNNITELMA\n'
printf 'Projekti: %s (numero %s)\n' "$PROJECT_ID" "$PROJECT_NUMBER"
printf 'GitHub: %s, repository_id=%s, owner_id=%s\n' "$REPOSITORY" "$REPOSITORY_ID" "$OWNER_ID"
printf 'Sallittu työnkulku: %s\n' "$WORKFLOW_REF"
printf 'Avaimeton palvelutili: %s\n' "$SERVICE_ACCOUNT_EMAIL"
printf 'Sallitut tapahtumat: push ja workflow_dispatch; vain refs/heads/main.\n'
printf 'Palvelutilin oikeudet: vain tämän projektin API-palvelujen ja API-avainten hallinta.\n'
printf 'Tämä on pysyvä delegointimääritys, joka antaa hyväksytylle ajolle lyhytikäisen tunnuksen.\n'
printf 'Repoa ja main-haaraa muuttamaan oikeutetut henkilöt voivat muuttaa sallitun työnkulun koodia.\n'
printf 'Tämä valtuutus ei lisää Google-tilin, IAM-käyttöoikeuksien tai laskutustilin hallintaa.\n'
printf 'Selainavain luodaan ja rajataan erillisessä GitHub-ajossa; tämä ohjelma ei tulosta avaimia.\n\n'
validate_state

is_ready() {
  python3 - "$TASK_TMP/validated-state.json" <<'PY'
import json,sys
s=json.load(open(sys.argv[1]))
sys.exit(0 if not any(s.values()) else 1)
PY
}

public_result() {
  printf '\nVALTUUTUS VALMIS. Lähetä seuraava julkinen rivi keskusteluun:\n%s\n' "$PROVIDER_RESOURCE"
  printf 'Projektinumero: %s\n' "$PROJECT_NUMBER"
  printf 'Palvelutili: %s\n' "$SERVICE_ACCOUNT_EMAIL"
  printf 'Google-arvioiden yhteyttä ei aktivoitu sivustolla tässä ajossa.\n'
}

if [[ "$mode" == 'plan' ]]; then
  printf '\nVain suunnitelma. Google Cloudiin ei tehty muutoksia.\n'
  exit 0
fi
if [[ "$mode" == 'check' ]]; then
  if is_ready; then public_result; exit 0; fi
  fail 'Alkuvaltuutus ei vielä ole valmis. Tarkistus ei tehnyt muutoksia.'
fi
if is_ready; then
  public_result
  exit 0
fi

[[ -t 0 ]] || fail 'Hyväksyntä vaatii päätteen. Aja tiedosto Cloud Shellissä; älä putkita sitä bashille.'
printf '\nHyväksy yllä kuvattu valtuutus kirjoittamalla täsmälleen:\nVALTUUTA %s\n> ' "$PROJECT_ID"
read -r consent
[[ "$consent" == "VALTUUTA ${PROJECT_ID}" ]] || fail 'Valtuutusta ei hyväksytty. Google Cloudiin ei tehty muutoksia.'

# Enable only bootstrap dependencies that were shown in the approved plan.
mapfile -t missing_apis < <(python3 - "$TASK_TMP/validated-state.json" <<'PY'
import json,sys
print('\n'.join(json.load(open(sys.argv[1]))['missingApis']))
PY
)
if ((${#missing_apis[@]})) && [[ -n "${missing_apis[0]}" ]]; then
  gc services enable "${missing_apis[@]}" --format='value(name)' >/dev/null
fi

# Now IAM can be read even for a brand-new project. Re-check the complete state
# before making trust or permission changes; a conflict stops rather than updates.
read_state
validate_state
state_flag() {
  python3 - "$TASK_TMP/validated-state.json" "$1" <<'PY'
import json,sys
print('yes' if json.load(open(sys.argv[1]))[sys.argv[2]] else 'no')
PY
}
if [[ "$(state_flag createPool)" == 'yes' ]]; then
  gc iam workload-identity-pools create "$POOL_ID" --location=global \
    --display-name='Siivouspalvelut GitHub' --description="$POOL_DESCRIPTION" \
    --format='value(name)' >/dev/null
fi
if [[ "$(state_flag createProvider)" == 'yes' ]]; then
  gc iam workload-identity-pools providers create-oidc "$PROVIDER_ID" --location=global \
    --workload-identity-pool="$POOL_ID" --display-name='Siivouspalvelut main' \
    --description="$PROVIDER_DESCRIPTION" --issuer-uri='https://token.actions.githubusercontent.com' \
    --attribute-mapping="$ATTRIBUTE_MAPPING" --attribute-condition="$ATTRIBUTE_CONDITION" \
    --format='value(name)' >/dev/null
fi
if [[ "$(state_flag createServiceAccount)" == 'yes' ]]; then
  gc iam service-accounts create "$SERVICE_ACCOUNT_ID" \
    --display-name='Siivouspalvelut GitHub' --description="$SERVICE_ACCOUNT_DESCRIPTION" \
    --format='value(name)' >/dev/null
fi

# Verify the trust provider and the keyless account before binding permissions.
read_state
validate_state
for required_resource in createPool createProvider createServiceAccount; do
  [[ "$(state_flag "$required_resource")" == 'no' ]] || fail 'Luotu resurssi ei vielä näy IAM-lukutarkistuksessa. Oikeuksia ei lisätä; tarkista tila myöhemmin --check-ajolla.'
done
mapfile -t missing_roles < <(python3 - "$TASK_TMP/validated-state.json" <<'PY'
import json,sys
print('\n'.join(json.load(open(sys.argv[1]))['missingRoles']))
PY
)
for role in "${missing_roles[@]}"; do
  [[ -n "$role" ]] || continue
  gc projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${SERVICE_ACCOUNT_EMAIL}" \
    --role="$role" --condition=None --format='value(etag)' >/dev/null
done
if [[ "$(state_flag grantServiceAccountAccess)" == 'yes' ]]; then
  gc iam service-accounts add-iam-policy-binding "$SERVICE_ACCOUNT_EMAIL" \
    --member="$PRINCIPAL" --role=roles/iam.workloadIdentityUser \
    --condition=None --format='value(etag)' >/dev/null
fi

read_state
validate_state
is_ready || fail 'Lopputarkistus jäi vajaaksi. Ei automaattista uusintaa; suorita --check myöhemmin.'
public_result
