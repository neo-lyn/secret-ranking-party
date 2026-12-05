<div align="center">

# Secret Ranking Party (순위 정해주는 파티, 순정파)

<img src="docs/screenshots/en/promo-en.webp" alt="Secret Ranking Party 15-second preview" width="100%">

[Play Secret Ranking Party](https://sunjeongpa.neo-lyn.workers.dev/) · [High-quality video (MP4)](docs/screenshots/en/promo-en.mp4?raw=true)

A party game in which participants cast secret votes and guess the resulting rankings.
Participants use their phones to play while following the game on a shared TV. No account or app installation is required.

[![CI](https://github.com/neo-lyn/secret-ranking-party/actions/workflows/ci.yml/badge.svg)](https://github.com/neo-lyn/secret-ranking-party/actions/workflows/ci.yml)

[한국어](README.md) · English

</div>

![Landing page](docs/screenshots/en/landing.png)

## Screenshots

| Mobile: Voting                              | Mobile: Submission                                    | Mobile: Results                                 |
| ------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------- |
| ![Vote](docs/screenshots/en/phone-vote.png) | ![Submitted](docs/screenshots/en/phone-submitted.png) | ![Result](docs/screenshots/en/phone-result.png) |

| TV: Lobby                                     | TV: Voting status                             |
| --------------------------------------------- | --------------------------------------------- |
| ![TV lobby](docs/screenshots/en/tv-lobby.png) | ![TV voting](docs/screenshots/en/tv-vote.png) |

| TV: Reveal                                      | Host: Setup                                       |
| ----------------------------------------------- | ------------------------------------------------- |
| ![TV reveal](docs/screenshots/en/tv-reveal.png) | ![Host setup](docs/screenshots/en/host-setup.png) |

The interface supports Korean and English. Use the language selector in the top right to switch languages.

The `/demo` route lets you preview the host, player, and TV screens at different stages of a sample party. Open a specific screen and stage directly with a URL like `/demo?view=tv&stage=reveal`.

## Gameplay

1. The host creates a party. Participants join via an invitation link or the QR code on the TV and enter a nickname.
2. The host selects suggested questions, writes new ones, or imports them from a CSV file. Questions can ask participants to select a participant or choose from a list of options.
3. Participants submit their votes. Vote counts and other participants' answers remain hidden from everyone, including the host, until the reveal. Optional reasons are displayed without names, although their authors may be identifiable when an answer receives few votes.
4. The host selects a quiz or has one generated at random. There are three quiz types:
   - "Who came 2nd?" — identify the participant or option at a given rank.
   - "What rank did Asher get?" — guess a participant's rank.
   - "Who did Mary vote for?" — guess a participant's vote.
5. Each correct guess earns one point. Ties use dense ranking (1, 1, 2). When a quiz asks how a particular participant voted, that participant sits it out.

Ending a party clears individual vote, reason and guess records and unused questions. Final scores, rankings, revealed answers (including a specific player’s vote) and reasons grouped by choice without author names are available for up to seven days and can be exported as a PDF. The current host can delete a live or ended party from the live database. This cannot recall results already displayed or PDFs saved on devices.

### Screens

| Screen      | URL                               | Purpose                                                                                                           |
| ----------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Host        | Browser used to create the party  | Manage questions, close voting, select quizzes, reveal results, manage the room and participants; optionally vote |
| Participant | `/?room=CODE`                     | Vote, submit guesses, view results, change nickname, propose or vote for a new host                               |
| TV          | `/?room=CODE&screen=tv&key=TVKEY` | Display the invitation QR code, questions, submission status and results without showing private answers          |
| Preview     | `/demo`                           | Preview a sample party's screens and game stages                                                                  |

### Party management

| Feature               | Description                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Room password         | Optional; checked on first join. The host can set, change or remove it.                                                                    |
| TV key                | Access to the TV screen requires a valid key.                                                                                              |
| Participant removal   | Removes a participant and blocks that identity from rejoining. The host can also change the room password at the same time.                |
| Nickname changes      | Participants can change their nicknames between questions. Previous results reflect the new name.                                          |
| Host handover         | The host can transfer control to another participant outside the guessing phase.                                                           |
| Host replacement vote | Available with at least two participants. Replacing the host requires a majority of the participants present when the proposal was opened. |
| Quiz sit-outs         | Participants sit out quizzes about their own votes. The host can see each participant's sit-out count.                                     |
| Personal code         | Available from the key icon in the room header. Used to recover an existing participant identity on another device or browser.             |
| Back to party         | Returns to the most recent party joined in the current browser.                                                                            |

## Tech stack

- [vinext](https://github.com/cloudflare/vinext): Next.js App Router-compatible framework built on Vite
- [Cloudflare Workers](https://developers.cloudflare.com/workers/), [D1](https://developers.cloudflare.com/d1/) (SQLite)
- React 19, [Radix UI](https://www.radix-ui.com/) (Dialog, Popover), [lucide](https://lucide.dev/), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)
- [pdf-lib](https://pdf-lib.js.org/): client-side PDF generation

## Local development

Requires Node.js 22.13 or later.

```bash
npm ci
npm run db:migrate:local   # Apply local D1 migrations before the first run
npm run dev
```

The development server runs at `http://localhost:5173`.

To test on a phone connected to the same network, run `npm run dev -- --host 0.0.0.0` and open the network URL printed by the development server.

| Command             | Description                              |
| ------------------- | ---------------------------------------- |
| `npm run dev`       | Start the development server             |
| `npm test`          | Run all tests (in-memory D1)             |
| `npm run typecheck` | Type checking                            |
| `npm run lint`      | Linting                                  |
| `npm run format`    | Format with Prettier                     |
| `npm run build`     | Production build                         |
| `npm run preview`   | Preview the build in the Workers runtime |

## Deployment to Cloudflare

A [Cloudflare account](https://dash.cloudflare.com/sign-up) is required. The project can be deployed on the free plan.

```bash
npx wrangler login
npx wrangler d1 create sunjeongpa
```

Set `database_id` in [`wrangler.jsonc`](wrangler.jsonc) to the ID returned by Wrangler, then run:

```bash
npm run db:migrate:remote
npm run deploy
```

Run `npm run db:migrate:remote` again when new migrations are added.

The deployment is available at a URL such as `https://sunjeongpa.<account>.workers.dev`. Deployment also registers the Cron Trigger for deleting expired parties. To change the Worker name, edit `name` in `wrangler.jsonc`.

The database ID and workers.dev URL are not secrets. Do not commit Cloudflare API tokens or `.dev.vars` files. The repository's `.gitignore` includes the relevant files.

### Privacy settings

- Before deployment, check the contact address in `app/privacy/page.tsx` and both translations of `/privacy`. The forms warn against personal information in names, questions, options, CSV imports and reasons. They do not automatically detect or block personal information.
- Set a long random Workers secret named `RATE_LIMIT_SECRET` for HMAC-SHA-256 rate limit identifiers. Without it, the existing SHA-256 scheme remains in use. Rotating the key resets the current 15-minute counters. Never commit the secret.
- Workers Observability is disabled by default. Check other account logging, [D1 location](https://developers.cloudflare.com/d1/configuration/data-location/), processing destinations, processors, legal basis and [Time Travel history](https://developers.cloudflare.com/d1/reference/time-travel/) on the deployed account. Recovery history lasts 7 days on Free and 30 days on Paid. Reapply deletions and expiry rules after restoration.
- Only parties ended on this version are compacted. Older results retain their original expiry unless deleted by the host.

### Deploy from GitHub

After creating the D1 database and applying its migrations, connect the GitHub repository in [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/). Use `main` as the production branch, the repository root as the root directory, `npm run build` as the build command, and `npx wrangler deploy` as the deploy command. Use Node.js 22.13 or later in the build environment.

### Usage and cost

A single deployment can host multiple parties. Each party is identified by a six-character room code.

Clients poll the server every two seconds during a game and stop polling when the party ends. Ten participants and one TV screen generate approximately 19,800 polling requests per hour, excluding other API calls.

See [Cloudflare pricing](https://developers.cloudflare.com/workers/platform/pricing/) for current request and database quotas.

## Question CSV format

Download the template from `Import from a CSV file → Download template` on the host screen. Edit it in a spreadsheet application and save it as a UTF-8 CSV file. Both English and Korean headers and values are accepted, including mixed-language files.

| Column            | Accepted values                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `question`        | Question text (up to 160 characters)                                                       |
| `answer_type`     | `people` / `choice`                                                                        |
| `choices`         | Multiple-choice questions only; 2–12 options separated by `\|`, e.g. `pizza\|tacos\|ramen` |
| `quiz`            | `later` (default) / `place` / `person_rank` / `person_vote`                                |
| `place`           | Rank to guess when `quiz` is `place` (1–40)                                                |
| `person`          | Participant nickname for `person_rank` or `person_vote`; leave empty to select during play |
| `reason_required` | `yes` / `no`                                                                               |

## Implementation

### Voting and state management

- Before the reveal, API responses exclude vote counts, rankings and voting reasons. The host and TV receive submission status only. Randomly generated rank-based quizzes use ranks that exist in the actual results.
- State updates use optimistic locking with a `revision` field. Concurrent writes use compare-and-swap to prevent votes and other updates from being overwritten.
- Host replacement proposals, removal notices and quiz sit-out status are included in the existing two-second polling response. Sit-out counts are derived from previous rounds rather than stored separately.
- The server and client share the game rules through `applyAction` in `lib/party`. Simulated participants in demo mode submit votes and guesses through the same function.

### Sessions and access control

On joining, each browser receives a random token. The server stores only its SHA-256 hash. A 10-character personal code allows participants to recover their identity on another device. Personal codes are also stored as hashes.

With only a room code, a guest can retrieve the party name, password requirement, participant count and whether the party has ended. Participants can access results using an existing session or their personal code. Anyone with a valid TV link can access final scores and revealed round history for seven days after the party ends, even without having joined. The TV displays final scores; its API response also includes per-question history.

Room passwords are stored as hashes of `partyCode:password:roomPassword` and checked on first join. The host cannot retrieve the original password. TV API requests require a random key in the `X-TV-Key` header. The key is included only in the host's response, allowing the host to recover the TV link after switching devices.

### Participant removal and host permissions

Removal applies to a participant identity, not to the individual using it. The server retains hashes of the removed identity's token and sessions and reserves its nickname. The removed identity cannot rejoin using its personal code or reuse its nickname. The browser retains its saved token and removal status. Removal does not block other identities belonging to the same person.

Host permissions are checked against hashes stored in the party state. After a handover or replacement vote, the former host's token, sessions and personal code lose host privileges. If the former host was playing, they remain a regular participant. A host joining through the invitation code retains their existing identity.

Eligibility to vote on a host replacement is determined when the proposal opens. Each eligible participant identity has one vote, including when resumed on another device. Multiple identities registered before the proposal can each vote; identities that join later cannot. The current host can reject an open proposal.

### Rate limits and data retention

- Party creation and failed personal-code or room-password attempts are rate-limited per IP in 15-minute windows. Successful verification attempts do not count towards the failure limit.
- Batched verification requests are capped at the party capacity of 40 participants.
- An hourly Cron Trigger deletes expired parties from the database.
- Internal server errors are not exposed to clients.

### Localization and PDF export

Interface strings are managed in `lib/i18n`. The server returns error message keys, which the client resolves in the user's selected language.

PDFs are generated in the browser. Nanum Gothic (OTF) is embedded as a font subset, and emoji glyph outlines from Noto Emoji are rendered as vector paths.

## Tests

GitHub Actions runs formatting checks, linting, type checking, tests and a production build.

| File                            | Coverage                                                                                                                                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/api.test.mjs`            | API flows using in-memory D1 (Miniflare), pre-reveal access restrictions, concurrent voting, guest access, passwords and TV keys, removal, host handover and replacement votes, quiz sit-outs, session recovery, rate limits |
| `tests/rules.test.mjs`          | Vote tallying and ties, question validation, CSV, demo mode, sit-outs and counts, removal, nickname changes, translations, saved links from before a host change                                                             |
| `tests/report.test.mjs`         | Korean and English PDF export, emoji, fonts and headers, pagination of long tied answers, tied winners and all-zero scores                                                                                                   |
| `tests/round-result.test.mjs`   | Reveal screens for participants who sat out or did not submit a guess                                                                                                                                                        |
| `tests/client-request.test.mjs` | Request failures and timeouts                                                                                                                                                                                                |
| `tests/entry-flow.test.mjs`     | JSDOM tests for result recovery, expired or deleted rooms (including offline and tab restoration), return banner updates after removal, saved and invalidated tokens, removal dialog errors and focus                        |
| `tests/queue-start.test.mjs`    | Draft preservation and prevention of question starts after another device reorders the queue                                                                                                                                 |

## Project structure

```text
app/
  page.tsx             URL-based screen selection (landing, room, TV, results)
  layout.tsx           Language selection (cookie, then browser language)
  demo/page.tsx        Client-side demo
  api/party/route.ts   Game API (HTTP handling)
  api/template/        CSV template download
components/            Landing, entry, room, host, results, TV and shared UI
hooks/usePartyRoom.ts  State polling and API requests
lib/
  party/               State transitions (actions), tallying and validation (rules), quizzes, response data (view)
  server/              D1 storage and rate limits (store), tokens and identity (identity)
  i18n/                Korean and English translations, suggested questions, sample names, quiz text
  csv.ts               Korean and English CSV parsing and generation
  report.ts            PDF generation
  room-path.ts         Screen URL handling
  saved-parties.ts     Locally saved parties and participant/host sessions
migrations/            D1 SQL migrations
tests/                 Node.js tests (in-memory D1 via Miniflare)
worker/index.ts        Workers entry point and security headers
```

Dependencies follow `app → components → hooks → lib`. Game rules (`lib/party`) do not depend on the storage layer (`lib/server`).

## License

The source code is licensed under the [MIT License](LICENSE).

Bundled fonts are distributed under the SIL Open Font License 1.1. The font files may not be sold on their own.

- [Pretendard](https://github.com/orioncactus/pretendard): UI ([license](public/fonts/Pretendard-LICENSE.txt))
- [Nanum Gothic](https://hangeul.naver.com/font): PDF export ([license](public/fonts/NanumGothic-LICENSE.txt))
- [Noto Emoji](https://fonts.google.com/noto/specimen/Noto+Emoji): Emoji in PDF exports ([license](public/fonts/NotoEmoji-LICENSE.txt))
