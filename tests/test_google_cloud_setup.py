"""Offline checks for authorization boundaries and accidental live activation."""

import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("google_setup", ROOT / "scripts/configure-google-cloud.py")
setup = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(setup)
NUMBER = "123456789012"
PROVIDER = f"projects/{NUMBER}/locations/global/workloadIdentityPools/siivouspalvelut-github/providers/github-main"


def key_metadata():
    return {"name": f"projects/{NUMBER}/locations/global/keys/{setup.KEY_ID}",
            "displayName": setup.KEY_DISPLAY_NAME,
            "annotations": dict(setup.ANNOTATIONS),
            "restrictions": {"browserKeyRestrictions": {"allowedReferrers": list(setup.REFERRERS)},
                             "apiTargets": [{"service": service} for service in setup.SERVICES]}}


class SetupBoundaries(unittest.TestCase):
    def test_missing_owner_authorization_has_no_ready_provider(self):
        value = setup.load_config(ROOT / "config/google-cloud.json")
        self.assertFalse(value["ready"])

    def test_provider_override_is_project_consistent_and_cannot_inject_outputs(self):
        config = json.loads((ROOT / "config/google-cloud.json").read_text())
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "config.json"
            path.write_text(json.dumps(config))
            self.assertEqual(setup.load_config(path, PROVIDER)["projectNumber"], NUMBER)
            for bad in [PROVIDER + "\nready=true", PROVIDER.replace("github-main", "other"),
                        PROVIDER.replace("siivouspalvelut-github", "other"), "https://example.com/provider"]:
                with self.subTest(provider=bad), self.assertRaises(setup.SetupError):
                    setup.load_config(path, bad)
            config["projectNumber"] = "999999999999"
            path.write_text(json.dumps(config))
            with self.assertRaises(setup.SetupError):
                setup.load_config(path, PROVIDER)

    def test_another_project_or_repository_cannot_be_substituted(self):
        config = json.loads((ROOT / "config/google-cloud.json").read_text())
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "config.json"
            for field in ["projectId", "serviceAccount", "repositoryId", "repositoryOwnerId", "repository"]:
                changed = {**config, field: "another-project-or-identity"}
                path.write_text(json.dumps(changed))
                with self.subTest(field=field), self.assertRaises(setup.SetupError):
                    setup.load_config(path, PROVIDER)

    def test_no_forks_pull_requests_or_other_workflows(self):
        env = {"GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": setup.REPOSITORY,
               "GITHUB_REPOSITORY_ID": setup.REPOSITORY_ID, "GITHUB_REPOSITORY_OWNER_ID": setup.OWNER_ID,
               "GITHUB_REF": "refs/heads/main", "GITHUB_WORKFLOW_REF": setup.WORKFLOW_REF,
               "GITHUB_EVENT_NAME": "push"}
        setup.check_workflow_environment(env)
        for field, value in [("GITHUB_REPOSITORY_ID", "111"), ("GITHUB_REPOSITORY_OWNER_ID", "222"),
                             ("GITHUB_EVENT_NAME", "pull_request_target"), ("GITHUB_REF", "refs/heads/feature"),
                             ("GITHUB_WORKFLOW_REF", setup.WORKFLOW_REF.replace("setup.yml", "other.yml"))]:
            with self.subTest(field=field), self.assertRaises(setup.SetupError):
                setup.check_workflow_environment({**env, field: value})

    def test_browser_key_must_have_exact_ownership_and_both_restrictions(self):
        setup.validate_key(key_metadata(), NUMBER)
        changes = []
        missing_referrer = key_metadata()
        del missing_referrer["restrictions"]["browserKeyRestrictions"]
        changes.append(missing_referrer)
        wildcard_referrer = key_metadata()
        wildcard_referrer["restrictions"]["browserKeyRestrictions"]["allowedReferrers"] = ["*"]
        changes.append(wildcard_referrer)
        extra_api = key_metadata()
        extra_api["restrictions"]["apiTargets"].append({"service": "places.googleapis.com"})
        changes.append(extra_api)
        unowned = key_metadata()
        unowned["annotations"] = {}
        changes.append(unowned)
        deleted = key_metadata()
        deleted["deleteTime"] = "2026-12-09T00:00:00Z"
        changes.append(deleted)
        account_key = key_metadata()
        account_key["serviceAccountEmail"] = setup.SERVICE_ACCOUNT
        changes.append(account_key)
        other_project = key_metadata()
        other_project["name"] = other_project["name"].replace(NUMBER, "999999999999")
        changes.append(other_project)
        for index, value in enumerate(changes):
            with self.subTest(index=index), self.assertRaises(setup.SetupError):
                setup.validate_key(value, NUMBER)

    def test_inspection_neither_mutates_nor_reads_key_strings(self):
        calls = []
        def fake(*args):
            calls.append(args)
            return [{"config": {"name": setup.SERVICES[0]}}] if args[1] == "list" else []
        result = setup.inspect({"projectNumber": NUMBER}, fake)
        self.assertIsNone(result["key"])
        self.assertEqual(calls, [("services", "list", "--enabled"),
                                 ("services", "api-keys", "list", "--show-deleted")])

    def test_new_key_is_created_restricted_before_its_value_is_retrieved(self):
        calls = []
        def fake(*args):
            calls.append(args)
            if args[:3] == ("services", "api-keys", "describe"):
                return key_metadata()
            if args[:3] == ("services", "api-keys", "get-key-string"):
                return {"keyString": "testbrowserkey012345678901234567890"}
            return {}
        setup.configure({"projectNumber": NUMBER}, {"enabledServices": [], "key": None}, fake)
        created = next(args for args in calls if args[:3] == ("services", "api-keys", "create"))
        self.assertIn("--allowed-referrers=https://henkkaha.github.io/*", created)
        self.assertIn("--api-target=service=maps-backend.googleapis.com", created)
        self.assertIn("--api-target=service=placewidgets.googleapis.com", created)
        self.assertEqual(calls[-2][:3], ("services", "api-keys", "describe"))
        self.assertEqual(calls[-1][:3], ("services", "api-keys", "get-key-string"))

    def test_failed_restriction_check_prevents_reading_key_string(self):
        calls = []
        def fake(*args):
            calls.append(args)
            return {**key_metadata(), "restrictions": {}}
        with self.assertRaises(setup.SetupError):
            setup.configure({"projectNumber": NUMBER}, {"enabledServices": list(setup.SERVICES), "key": key_metadata()}, fake)
        self.assertFalse(any("get-key-string" in args for args in calls))

    def test_existing_restricted_key_is_reused_without_mutation(self):
        calls = []
        def fake(*args):
            calls.append(args)
            return key_metadata() if "describe" in args else {"keyString": "testbrowserkey012345678901234567890"}
        setup.configure({"projectNumber": NUMBER}, {"enabledServices": list(setup.SERVICES), "key": key_metadata()}, fake)
        self.assertFalse(any(any(operation in args for operation in ("enable", "create", "update", "delete")) for args in calls))

    def test_artifact_never_activates_ratings_or_verifies_unconfirmed_companies(self):
        original = {"enabled": True, "browserApiKey": "", "allowedOrigins": setup.ORIGINS,
                    "profiles": {"example": {"mappingVerified": False}}}
        before = copy.deepcopy(original)
        result = setup.browser_config(original, "testbrowserkey012345678901234567890")
        self.assertFalse(result["enabled"])
        self.assertFalse(result["profiles"]["example"]["mappingVerified"])
        self.assertEqual(original, before)
        with self.assertRaises(setup.SetupError):
            setup.browser_config({**original, "allowedOrigins": ["https://example.com"]}, "testbrowserkey012345678901234567890")


if __name__ == "__main__":
    unittest.main()
