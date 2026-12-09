#!/usr/bin/env python3
"""Prepare one restricted browser key. Never enables the public Google widget.

Google authentication is supplied by the named GitHub Actions workflow through
Workload Identity Federation and a dedicated service account. No key files are
created here. The generated browser configuration is deliberately disabled.
"""

import argparse
import copy
import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys

PROJECT = "siivouspalvelut-517219"
REPOSITORY = "henkkaha/siivouspalvelut"
REPOSITORY_ID = "1490247816"
OWNER_ID = "312113495"
SERVICE_ACCOUNT = f"siivouspalvelut-github@{PROJECT}.iam.gserviceaccount.com"
PROVIDER_RE = re.compile(r"projects/([0-9]{6,20})/locations/global/workloadIdentityPools/siivouspalvelut-github/providers/github-main")
WORKFLOW_REF = f"{REPOSITORY}/.github/workflows/google-cloud-setup.yml@refs/heads/main"
KEY_ID = "siivouspalvelut-browser"
KEY_DISPLAY_NAME = "Siivouspalvelut browser"
SERVICES = ("maps-backend.googleapis.com", "placewidgets.googleapis.com")
REFERRERS = ("https://henkkaha.github.io/*",)
ORIGINS = ["https://henkkaha.github.io"]
ANNOTATIONS = {"managed-by": "siivouspalvelut-github", "github-repository-id": REPOSITORY_ID}


class SetupError(Exception):
    pass


def load_config(path, provider_override="", mode_override=""):
    config = json.loads(Path(path).read_text(encoding="utf-8"))
    expected = {"projectId": PROJECT, "serviceAccount": SERVICE_ACCOUNT,
                "repository": REPOSITORY, "repositoryId": REPOSITORY_ID,
                "repositoryOwnerId": OWNER_ID}
    for field, value in expected.items():
        if config.get(field) != value:
            raise SetupError(f"Unexpected {field}; no Cloud actions are allowed.")
    provider = provider_override or config.get("workloadIdentityProvider") or ""
    mode = mode_override or config.get("mode")
    if mode not in ("inspect", "configure"):
        raise SetupError("Only inspect and configure modes are supported.")
    if not provider:
        if config.get("projectNumber") is not None:
            raise SetupError("A project number without a provider is inconsistent.")
        return {**config, "mode": mode, "ready": False}
    match = PROVIDER_RE.fullmatch(provider)
    if not match:
        raise SetupError("The provider must belong to the dedicated Siivouspalvelut pool.")
    number = match.group(1)
    if config.get("projectNumber") is not None and str(config["projectNumber"]) != number:
        raise SetupError("Project number and provider do not match.")
    return {**config, "mode": mode, "ready": True,
            "workloadIdentityProvider": provider, "projectNumber": number}


def check_workflow_environment(env=os.environ):
    expected = {"GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": REPOSITORY,
                "GITHUB_REPOSITORY_ID": REPOSITORY_ID, "GITHUB_REPOSITORY_OWNER_ID": OWNER_ID,
                "GITHUB_REF": "refs/heads/main", "GITHUB_WORKFLOW_REF": WORKFLOW_REF}
    for key, value in expected.items():
        if env.get(key) != value:
            raise SetupError(f"Unexpected workflow context: {key}.")
    if env.get("GITHUB_EVENT_NAME") not in ("push", "workflow_dispatch"):
        raise SetupError("This event is not authorized to use Google Cloud.")


def gcloud_json(*args):
    command = ["gcloud", *args, f"--project={PROJECT}", "--quiet", "--format=json"]
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=180, check=False)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise SetupError("Google Cloud command could not complete; no automatic retry.") from exc
    if result.returncode:
        # Do not echo gcloud output: authentication or key material must not enter logs.
        code = next((code for code in ("PERMISSION_DENIED", "UNAUTHENTICATED", "NOT_FOUND",
                                      "FAILED_PRECONDITION", "RESOURCE_EXHAUSTED")
                     if code in result.stderr), "GCLOUD_ERROR")
        raise SetupError(f"Google Cloud returned {code} during {' '.join(args[:3])}.")
    try:
        return json.loads(result.stdout) if result.stdout.strip() else {}
    except json.JSONDecodeError as exc:
        raise SetupError("Unexpected Google Cloud response format.") from exc


def validate_key(metadata, project_number):
    expected_name = f"projects/{project_number}/locations/global/keys/{KEY_ID}"
    if metadata.get("name") != expected_name:
        raise SetupError("Key metadata does not match the authorized project and key ID.")
    if metadata.get("deleteTime"):
        raise SetupError("The dedicated browser key was deleted. It will not be restored automatically.")
    if metadata.get("displayName") != KEY_DISPLAY_NAME or metadata.get("annotations") != ANNOTATIONS:
        raise SetupError("The existing key is not owned by this setup. No key will be overwritten.")
    if metadata.get("serviceAccountEmail"):
        raise SetupError("A service-account-bound key cannot be published as a browser key.")
    restrictions = metadata.get("restrictions") or {}
    if set(restrictions) != {"browserKeyRestrictions", "apiTargets"}:
        raise SetupError("Browser key restrictions are incomplete or unexpected.")
    browser = restrictions["browserKeyRestrictions"]
    if set(browser) != {"allowedReferrers"} or sorted(browser["allowedReferrers"]) != sorted(REFERRERS):
        raise SetupError("The key is not restricted to the approved website origin.")
    targets = restrictions["apiTargets"]
    if len(targets) != len(SERVICES) or any(set(target) != {"service"} for target in targets):
        raise SetupError("The API restriction list does not match the approved services.")
    if sorted(target["service"] for target in targets) != sorted(SERVICES):
        raise SetupError("The key allows unexpected APIs.")
    return expected_name


def browser_config(template, key_string):
    if not isinstance(key_string, str) or not re.fullmatch(r"[A-Za-z0-9_-]{20,200}", key_string):
        raise SetupError("The API returned an invalid browser key string.")
    if template.get("allowedOrigins") != ORIGINS or not isinstance(template.get("profiles"), dict):
        raise SetupError("The browser configuration template has unexpected origins or profiles.")
    result = copy.deepcopy(template)
    result["browserApiKey"] = key_string
    result["enabled"] = False
    return result


def inspect(config, run=gcloud_json):
    services = run("services", "list", "--enabled")
    enabled = {item.get("config", {}).get("name") for item in services}
    keys = run("services", "api-keys", "list", "--show-deleted")
    name = f"projects/{config['projectNumber']}/locations/global/keys/{KEY_ID}"
    matching = [item for item in keys if item.get("name") == name]
    if len(matching) > 1:
        raise SetupError("More than one dedicated browser key was returned.")
    key = matching[0] if matching else None
    if key:
        validate_key(key, config["projectNumber"])
    return {"enabledServices": sorted(enabled - {None}), "key": key}


def configure(config, state, run=gcloud_json):
    missing = [service for service in SERVICES if service not in state["enabledServices"]]
    if missing:
        run("services", "enable", *missing)
    key = state["key"]
    if key is None:
        run("services", "api-keys", "create", f"--key-id={KEY_ID}",
            f"--display-name={KEY_DISPLAY_NAME}",
            "--annotations=" + ",".join(f"{key}={value}" for key, value in ANNOTATIONS.items()),
            "--allowed-referrers=" + ",".join(REFERRERS),
            *[f"--api-target=service={service}" for service in SERVICES])
    # Read back and validate restrictions before retrieving the browser key string.
    key = run("services", "api-keys", "describe", KEY_ID)
    name = validate_key(key, config["projectNumber"])
    response = run("services", "api-keys", "get-key-string", name)
    return response.get("keyString"), name


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    path.chmod(0o600)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--validate-workflow", action="store_true", help="Validate public settings only; no Google calls.")
    parser.add_argument("--config", default="config/google-cloud.json")
    parser.add_argument("--template", default="integrations/google-ratings.config.json")
    parser.add_argument("--output-dir")
    args = parser.parse_args()
    config = load_config(args.config, os.environ.get("INPUT_PROVIDER", ""), os.environ.get("INPUT_MODE", ""))
    check_workflow_environment()
    if args.validate_workflow:
        output_path = os.environ.get("GITHUB_OUTPUT")
        if not output_path:
            raise SetupError("GITHUB_OUTPUT is unavailable.")
        with open(output_path, "a", encoding="utf-8") as output:
            output.write("ready=" + ("true" if config["ready"] else "false") + "\n")
            output.write("mode=" + config["mode"] + "\n")
            if config["ready"]:
                output.write("provider=" + config["workloadIdentityProvider"] + "\n")
        print("Cloud settings validated." if config["ready"] else "Waiting for the owner's Google Cloud authorization; no Cloud call was made.")
        return
    if not config["ready"]:
        raise SetupError("The owner has not supplied the authorized provider URI.")
    if not args.output_dir:
        raise SetupError("An explicit artifact directory is required.")
    directory = Path(args.output_dir)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if directory.is_symlink() or any(directory.iterdir()):
        raise SetupError("The artifact directory must be empty and not a symlink.")
    state = inspect(config)
    report = {"projectId": PROJECT, "projectNumber": config["projectNumber"],
              "mode": config["mode"], "checkedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
              "requiredServices": list(SERVICES), "enabledServices": state["enabledServices"],
              "browserKeyPresent": state["key"] is not None, "publicWidgetEnabled": False,
              "costLimitEstablished": False,
              "note": "Owner authorization and billing are prerequisites. Free monthly usage is not a hard spending cap. No Google review content is fetched by this workflow."}
    if config["mode"] == "configure":
        key_string, key_name = configure(config, state)
        template = json.loads(Path(args.template).read_text(encoding="utf-8"))
        candidate = browser_config(template, key_string)
        print("::add-mask::" + key_string)
        write_json(directory / "google-ratings.disabled.json", candidate)
        report.update({"browserKeyPresent": True, "browserKeyResource": key_name,
                       "enabledServices": sorted(set(state["enabledServices"]) | set(SERVICES)),
                       "restrictionsVerified": True})
    write_json(directory / "google-cloud-report.json", report)
    print("Google Cloud setup checked. The public website remains unchanged and Google ratings stay disabled.")


if __name__ == "__main__":
    try:
        main()
    except (SetupError, OSError, ValueError, KeyError) as error:
        print(f"Setup stopped: {error}", file=sys.stderr)
        sys.exit(1)
