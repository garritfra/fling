# Firebase stages and deployment

| Stage | Firebase project | Alias in `.firebaserc` | Used by | Deployed |
|---|---|---|---|---|
| local | emulators | `dev` (project ID only) | `npm run emulators` + `npm run start:emulator` | never |
| tests | emulators | `demo-fling` | `npm run test:rules`, `npm run test:functions` | never |
| dev | `sunny-emblem-184106` | `dev` | development builds, pull request previews (Android) | on every push to `main` |
| prod | `fling-list` | `prod` | the released app, pull request previews (web) | on every push to `main` |

A deploy consists of the security rules, the indexes and the Cloud Functions of the codebase `notifications`:
`firebase deploy --only firestore,functions:notifications`. It runs in
[`deploy-firebase.yml`](../.github/workflows/deploy-firebase.yml), which `ci.yml` calls for both stages once the checks
have passed. Nobody deploys from their own computer, so what runs in a project is always a commit that passed CI.

- **dev** follows `main`. Pull request previews of the Android app run against it, those of the web app against prod.
  The rules of a pull request only apply there once it is merged.
- **prod** follows `main` too, without approval. The web app comes last, see below.
- **Rules and functions must keep working with older versions:** with the Android app that is still in the store, and
  with the web app that is open in someone's browser.
- **Older versions keep new fields:** documents they write back as a whole are `stored(…)` in `schema/index.ts`, which
  keeps fields they do not know.
- The Android app is released separately with a version tag, see [`releasing.md`](releasing.md).
- Without `--force`, a deploy fails if it would delete a function or if a function with a retry policy
  (`retry: true`) is new. For prod, start the deploy by hand with it:
  `gh workflow run deploy-prod.yml --ref main -f force=true`. Then re-run the failed jobs of the CI run, which also
  deploys the web app.
  For dev, deploy once from your computer:
  `npx firebase deploy --only functions:notifications --project dev --force`.

### Web app

The job `deploy-web` in `ci.yml` publishes the web app to https://fling-list.web.app on every push to `main`. It waits
for the rules and functions of the same commit to be deployed to prod. If that fails, the web app stays as it is.

The addresses of the public pages (`/r/`, `/view/`, `/join/`, `/l/`, `/about`) lead to the Cloud Function `pages`. Hosting
connects them when the web app is deployed. The function has to exist by then: after deploying it to a project for the
first time, deploy the web app again (for prod, repeat the job `deploy-web`).

This and the web previews of pull requests are the only deploys with a stored key: the repository secret `FIREBASE_SERVICE_ACCOUNT_FLING_LIST`, a key of the
service account `github-action-339972678@fling-list.iam.gserviceaccount.com`.

## Signing in to Google Cloud

Apart from the web app and its previews, the workflows hold no key. GitHub issues a short-lived token for each run, and Google Cloud exchanges it for
the deploy service account of that stage (Workload Identity Federation). The service account only accepts
runs of this repository in the GitHub environment of its stage, so a pull request or another branch cannot
deploy to prod.

Each GitHub environment (`dev`, `prod`) has two variables, no secrets:

| Variable | Value |
|---|---|
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/<project number>/locations/global/workloadIdentityPools/github/providers/fling` |
| `GCP_SERVICE_ACCOUNT` | `github-deploy@<project ID>.iam.gserviceaccount.com` |

## One-time setup

Run this once per stage, with `gcloud` signed in as an owner of the project.

```sh
STAGE=dev                        # then again with: prod
PROJECT_ID=sunny-emblem-184106   # then again with: fling-list
REPO=garritfra/pudding
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
SA="github-deploy@$PROJECT_ID.iam.gserviceaccount.com"
# How GitHub names this repository in its tokens: with the IDs of the owner and the repository, e.g. repo:owner@1/name@2
SUBJECT=$(gh api "repos/$REPO/actions/oidc/customization/sub" --jq .sub_claim_prefix)

gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project "$PROJECT_ID"

# Trust tokens that GitHub issues for this repository, and nothing else.
gcloud iam workload-identity-pools create github --project "$PROJECT_ID" --location global \
  --display-name "GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc fling --project "$PROJECT_ID" --location global \
  --workload-identity-pool github \
  --issuer-uri https://token.actions.githubusercontent.com \
  --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition "assertion.repository == '$REPO'"

# The account that deploys. Only runs in the GitHub environment of this stage may act as it.
gcloud iam service-accounts create github-deploy --project "$PROJECT_ID" --display-name "GitHub Actions deploy"
gcloud iam service-accounts add-iam-policy-binding "$SA" --project "$PROJECT_ID" \
  --role roles/iam.workloadIdentityUser \
  --member "principal://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/subject/${SUBJECT}:environment:$STAGE"

# What a deploy of rules, indexes and functions needs.
for ROLE in firebase.viewer firebaserules.admin datastore.indexAdmin cloudfunctions.admin run.admin \
  eventarc.admin cloudtasks.admin cloudscheduler.admin artifactregistry.admin iam.serviceAccountUser serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:$SA" --role "roles/$ROLE" \
    --condition None --quiet > /dev/null
done

gh api -X PUT "repos/$REPO/environments/$STAGE" > /dev/null
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env "$STAGE" --repo "$REPO" \
  --body "projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/fling"
gh variable set GCP_SERVICE_ACCOUNT --env "$STAGE" --repo "$REPO" --body "$SA"
```

Then, in the browser:

1. **Protect the environments.** GitHub → Settings → Environments: limit "Deployment branches and tags" to
   the branch `main` and the tags `v*` for `prod`, and to `main` for `dev`. Leave "Required reviewers" off, or
   every deploy waits for approval.
2. **Prepare a project for the functions.** They need the Blaze plan and these APIs, which the deploy account
   may not turn on itself:
   `gcloud services enable cloudfunctions.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com run.googleapis.com eventarc.googleapis.com pubsub.googleapis.com cloudtasks.googleapis.com cloudscheduler.googleapis.com cloudbilling.googleapis.com firebaseextensions.googleapis.com --project <project ID>`.
   The first deploy of the functions to a project needs `--force` (see above), which also sets how long old
   build images are kept. If it fails with "Permission denied while using the Eventarc Service Agent", Google
   Cloud is still setting itself up: run it again a few minutes later.
   A stage without billing can still get rules and indexes: pass `functions: false` to `deploy-firebase.yml`.
3. **Remove the old key**, once a deploy to prod has gone through: delete the repository secret
   `GCP_SA_KEY` (`gh secret delete GCP_SA_KEY`) and the service account key it contained (Google Cloud
   console → IAM → Service accounts → Keys).

If a deploy fails with a missing permission, the error names it; add the role that contains it to the loop
above.

## Local development against the emulators

```sh
npm --prefix functions ci   # once
npm run emulators           # Auth, Firestore, Functions and Cloud Tasks; UI on http://localhost:4000
npm run start:emulator      # Metro; the development build then talks to the emulators
```

- The app shows an "Emulator" badge at the top while it talks to the emulators. Production builds ignore
  the switch (`src/lib/emulator.ts`).
- The emulators run under the ID of the dev project, because that is the project in the app's
  `google-services.json`; under another ID the app's data would not show up in the Emulator UI and would not
  trigger the functions. Nothing is read from or written to the real project, with one exception: the
  functions send push notifications through it if you are signed in with `gcloud auth application-default login`.
- Data is kept in `.emulator-data/` (not committed) when the emulators are stopped with Ctrl+C and loaded
  again at the next start. Delete the folder to start empty.
- Physical device instead of the Android emulator: `EXPO_PUBLIC_EMULATOR_HOST=<IP of your computer> npm run start:emulator`.
