# Convirza Inference GraphQL

Answers the same questions as [convirza-inference-engine](../convirza-inference-engine/),
but by querying the conversation intelligence API directly. Use it when the cut of the
data you want does not match a ready-made report — several indicators at once, a
breakdown by two or three things together, or a field combination nobody built a tool
for.

**This skill cannot write.** Not by convention: the API it talks to exposes queries and
nothing else, so there is no call it could make that changes anything. The connector's
tools for ordering numbers and changing where calls ring are not on this surface at all.

## How it signs in

Unlike its sibling, this skill does not go through the connector. It authenticates
itself from Convirza API credentials you already keep, so **you never type a secret into
the conversation**. Point it at them once and it handles the rest — exchanging them for
a token, saving it, and renewing it when it expires.

It looks in this order and stops at the first it finds:

1. `CONVIRZA_API_KEY` and `CONVIRZA_API_SECRET` in your environment
2. the path in `CONVIRZA_CREDENTIALS`
3. `~/.convirza/credentials.json`

If none are there it asks you where to look. The file can be JSON with `api_key` and
`api_secret`, or plain `KEY=VALUE` lines.

Create the credential at **Portal → API Access**, and make it **Read Only** — it is
enough for everything here, and it limits what a leaked token could do. See the
[security notes](../../README.md#security-and-privacy) for the rest.

This needs the sandbox to reach the internet, which is on by default. Some organisations
turn network egress off or restrict it to an allowlist; there, use
[convirza-inference-engine](../convirza-inference-engine/) instead.

## What you can ask

You do not invoke this skill — Claude loads it when a question needs a cut the
ready-made tools cannot express:

- Average scorecard total by campaign by month, for answered calls over two minutes.
- Which calls last quarter scored under 40 on one indicator and over 70 on another?
- Call volume by day of week by ad source for Q4.
- Top ten routes by average indicator score — but show me their call counts, not scores.
- Break the last month down by hour of day and tell me when we miss the most.
- Show me that call's transcript as speaker turns with timings.

The last two are the shapes that are awkward anywhere else: an arbitrary pair of
groupings, and transcript segments with who spoke when.

## Things that change what an answer means

- **Every query is time-bounded**, and at most 366 days wide. There is no "all time".
- **Time buckets use your account's timezone**, not UTC — so a daily breakdown here can
  differ from one the connector's tools produce. Set your account timezone if days are
  landing oddly; accounts without one are bucketed in UTC.
- **Period ends are exclusive.** "December" means `[Dec 1, Jan 1)`, so consecutive
  periods tile without counting a call on the boundary twice.
- **Aggregates are capped at 10,000 groups.** Past that the result is cut short, and
  Claude will say so rather than present a truncated leaderboard as complete.
- **A null score is not a zero.** A scorecard with no total has not been evaluated; an
  indicator absent from a call was not scored on it. Claude reports these as unscored
  rather than counting them as nothing.
- **Three score scales are in play** — indicators 0–99, scorecard totals 0–100, pass
  rates 0.0–1.0. Don't compare them to each other.
- **Scope is fixed by the credential.** You cannot filter by org unit, and nothing you
  ask can widen what the credential already reaches.
- **An indicator with no namespace path is invisible here** — it cannot be filtered on
  or returned, so this can list fewer indicators than the Convirza UI shows for the same
  call. Custom per-account indicators are the usual reason.

## What it cannot do

Said plainly, because the nearest-looking answer is worse than none:

- **Give you a recording.** Recording links are not on this surface. Ask
  [convirza-inference-engine](../convirza-inference-engine/) for those.
- **Search by what was said.** You can read the transcript of a call found another way;
  you cannot filter calls by their contents.
- **Explain a score.** Indicator scores are numbers; the reasoning behind them is not
  exposed.
- **Break a scorecard into sections.** Per-section scores are not stored, so there is
  nothing to return — a number there would have been computed and presented as recorded.
- **Tell you a transcript's language.** Transcripts are not all English, and the
  language is not published. Do not assume it.
- **Live calls, SMS threads, or uploading a recording for scoring.** None are on this
  surface.
- **Anything outside your account.** No benchmarks, no industry comparison.

## How it connects

`POST` to the conversation intelligence endpoint with a Bearer token, defaulting to
production. Override with `CONVIRZA_INFERENCE_URL` to point at another environment, and
`CONVIRZA_OAUTH_URL` for where tokens are issued.

Access tokens last 7 days and refresh tokens 30. The skill reuses a saved token and only
exchanges again when it has expired, so a working setup asks nothing of you week to week
— in Claude Code, where the saved token persists between sessions. On claude.ai the
sandbox does not carry over, so it signs in again each conversation; your credentials
need to be reachable there too.
