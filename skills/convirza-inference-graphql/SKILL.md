---
name: convirza-inference-graphql
description: Query Convirza conversation intelligence directly over GraphQL, for cuts of call data that the connector's ready-made tools cannot express — arbitrary groupings and metric combinations, filters on several indicators at once, transcript segments with speaker and timing, or any field combination in one round trip. Signs in on its own from Convirza API credentials the user already keeps on disk or in environment variables, exchanges them for a token and reuses it. Use when someone asks for a breakdown that does not match a ready-made report, wants to explore what the call data can answer, or is building and debugging queries against the conversation intelligence schema.
---

# Convirza Conversation Intelligence — direct GraphQL

The API answers three collections over one endpoint: **Conversation** (the call
and what was said), **Scoring** (indicator scores and scorecard results), and
**Routing** (how the call arrived). Two root entry points return rows —
`conversations` and `indicators` — and `conversationStats` returns aggregates.

**Every number in an answer must come from a response.** Never estimate,
extrapolate, or carry a figure from an earlier turn into a new one.

## Use the connector first when it can answer

This plugin also ships the Convirza MCP connector, and `convirza-inference-engine`
covers the same data through it. **When that connector is connected and one of its
tools answers the question, use the tool and stop** — it is already authenticated
for this user, needs no credentials, and asks nothing of them.

Come here when the question needs something those tools cannot express: a
breakdown by two or three things at once, a filter on several indicators together,
transcript segments with speaker and timing, or a field combination nobody built a
tool for. "Average scorecard total by campaign by month, for calls over two
minutes where politeness scored under 40" is one query here and is not a tool call
anywhere.

Do not ask for credentials to answer something the connector already could.

## Signing in

This skill authenticates itself. It needs Convirza API credentials, which it
**reads from where the user keeps them** — it never asks anyone to type a secret
into the conversation.

### Rule: the secret is read, never shown

Read credentials straight into the request. Do not print them, echo them, write
them into a reply, include them in a command whose output you will show, or copy
them anywhere other than the token request below. The same applies to the tokens
you get back. If you must report on a credential, say whether it worked — never
what it is.

### Finding the credentials

Check, in order, and stop at the first that exists:

1. `CONVIRZA_API_KEY` and `CONVIRZA_API_SECRET` in the environment
2. `$CONVIRZA_CREDENTIALS` — a path the user has set
3. `~/.convirza/credentials.json`

If none are present, **ask the user where their credentials are** and accept a
path. Say where to get them if they have none:

> Portal → API Access. Create a **Read Only** credential for this — it is enough
> for every query here, and it limits what a leaked token could do.

Accept either shape at whatever path they give:

```json
{ "api_key": "...", "api_secret": "..." }
```

```
CONVIRZA_API_KEY=...
CONVIRZA_API_SECRET=...
```

Do not go hunting through the filesystem for credentials, and do not read a file
the user did not point you at.

### Exchanging them for a token

```bash
OAUTH=${CONVIRZA_OAUTH_URL:-https://platform-oauth.convirza.com}
mkdir -p ~/.convirza && chmod 700 ~/.convirza

# From a JSON credentials file, without the values passing through any output.
jq '{grant_type: "client_credentials", api_key, api_secret}' "$CRED" > /tmp/req.json

curl -sS "$OAUTH/oauth/token/client-credentials" \
  -H 'Content-Type: application/json' --data @/tmp/req.json \
  | jq '.data | {access_token, refresh_token, expires_at: (now + .expires_in)}' \
  > ~/.convirza/inference-token.json

rm -f /tmp/req.json
chmod 600 ~/.convirza/inference-token.json
```

From environment variables instead, build the body with
`jq -n --arg k "$CONVIRZA_API_KEY" --arg s "$CONVIRZA_API_SECRET" '{grant_type:"client_credentials", api_key:$k, api_secret:$s}'`.

The access token lasts **7 days**, the refresh token **30 days**. Reuse the saved
token; only exchange again when it is missing or expired. Never `cat` the token
file to check it — test `expires_at` against the clock.

A `401` here means the credentials are wrong or revoked. Say so and stop; do not
retry, and do not fall back to asking for them in the chat.

### Refreshing

```bash
jq '{refresh_token}' ~/.convirza/inference-token.json > /tmp/r.json
curl -sS "$OAUTH/oauth/refresh-token" -H 'Content-Type: application/json' --data @/tmp/r.json \
  | jq '.data | {access_token, refresh_token, expires_at: (now + .expires_in)}' \
  > ~/.convirza/inference-token.json.new
rm -f /tmp/r.json && mv ~/.convirza/inference-token.json.new ~/.convirza/inference-token.json
```

**Refresh tokens are single use.** Every refresh returns a new pair, so the new
one must replace the old or the next refresh fails. Write the whole file, do not
patch one field. Refreshing also stops working if the key is revoked, its secret
rotated, the password changed or the user deactivated — all of which mean going
back to the credentials, not retrying.

## Making a query

```bash
URL=${CONVIRZA_INFERENCE_URL:-https://prod-inference-engine-api.convirza.com/inference}
TOKEN=$(jq -r .access_token ~/.convirza/inference-token.json)

cat > /tmp/q.graphql <<'GQL'
query ($filter: ConversationFilter!, $first: Int) {
  conversations(filter: $filter, first: $first) {
    nodes { id callDate durationSeconds disposition agent { name } }
    pageInfo { hasNextPage endCursor }
  }
}
GQL

jq -n --rawfile q /tmp/q.graphql --argjson v '{
  "filter": { "callDate": { "from": "2026-11-01T00:00:00Z", "to": "2026-12-01T00:00:00Z" } },
  "first": 50
}' '{query: $q, variables: $v}' > /tmp/payload.json

curl -sS "$URL" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' --data @/tmp/payload.json | jq .
```

Build the payload with `jq` rather than interpolating into a shell string —
GraphQL documents are full of quotes, braces and newlines, and hand-escaping them
is where these calls usually go wrong.

One query per request: batching is rejected, and so is more than one root field.

If a query returns `UNAUTHENTICATED`, refresh once and retry. If it fails again,
stop and report it.

## Find out what exists before you guess

**Indicator paths are data, not schema.** Introspection cannot reveal them, and a
path the database does not know is an *error* rather than an empty result — so a
typo cannot be found by trial either. Read the list first whenever filtering or
grouping by an indicator:

```graphql
{ indicators { namespace name } }
```

That is exactly the set `IndicatorFilter.namespace` accepts. It is **not** a list
of indicators you have data for: a listed indicator with no matches means nothing
matched, not that something is broken. Indicators defined for a single account are
absent from it and cannot be filtered on, though their scores still appear on
individual conversations.

**Introspection is on** for any authenticated caller, so the schema is
discoverable and every field carries a description explaining its nulls and
traps — read them rather than assuming. GraphiQL being disabled is a separate
thing and does not block introspection.

## The traps that produce confidently wrong answers

**Timestamps need an explicit UTC offset.** `2026-12-01T00:00:00Z` or
`2026-12-01T00:00:00-05:00`. A bare `2026-12-01T00:00:00` is rejected — reading it
as local time would shift every date-bounded query by hours depending on which pod
served it.

**`from` is inclusive, `to` is exclusive.** Consecutive ranges tile exactly:
`[Dec 1, Jan 1)` then `[Jan 1, Feb 1)` counts every call once. Do not subtract a
second to "fix" a boundary.

`callDate` is required on every filter and may span at most 366 days.

**Numeric bounds name their own comparison** — there is no `min`/`max`:

| They asked for | Send |
|---|---|
| longer than a minute | `{ greaterThan: 60 }` |
| a minute or longer | `{ atLeast: 60 }` |
| under thirty seconds | `{ lessThan: 30 }` |
| thirty seconds or less | `{ atMost: 30 }` |

An empty `{}` matches any value — on an indicator filter that means "scored for
this indicator at all, whatever the value", which is useful and easy to send by
accident.

**`disposition` is matched exactly and case-sensitively**, and two values contain a
real space: `ANSWERED`, `BUSY`, `FAILED`, `NO ANSWER`, `NONE`, `REFERRAL`,
`HANGUP`, `VOICEMAIL`, `CALLER HANGUP`, `VOICEAGENT`. A value outside that set is
an error, not an empty page.

**On transcripts, null and empty differ.** Null `segments` means no segment data
was stored or it could not be parsed; an empty list means it parsed and there were
none. Reporting a storage failure as a silent call is the mistake this prevents.
`text` and `segments` are stored separately and can disagree — do not assemble one
from the other.

**Three different score scales.** Indicator scores are 0–99, scorecard
`totalScore` is 0–100, `scorecardPassRate` is a proportion from 0.0 to 1.0. A null
`totalScore` means not yet evaluated — not zero — and `passed: null` is not a
failure.

**You cannot filter by org unit, and must not try.** The service applies the
caller's own scope to every query and no input can widen it.

## Aggregates

`conversationStats` takes the same filter as `conversations`, so a statistic and
the rows behind it always describe the same set.

```graphql
query ($filter: ConversationFilter!) {
  conversationStats(
    filter: $filter
    breakdownBy: [CAMPAIGN, TIME_MONTH]
    orderBy: { metric: AVERAGE_TOTAL_SCORE, direction: DESC }
  ) {
    select { key { breakdown id label } metrics { callCount averageTotalScore } }
    moreExist
    groupCount
  }
}
```

- **What gets computed is what you select.** Reading `metrics { callCount }` is
  what counts. Select at least one metric or the query is rejected.
- At most **4** breakdowns. An empty `breakdownBy` gives one group covering the
  whole filtered set — that is how to ask for a single number.
- **Not paginated.** At most 10,000 groups come back, chosen by `orderBy`. Check
  `moreExist`: when true the cap bit, and the fix is to narrow the filter or group
  by less, never to page.
- Grouping by `INDICATOR` or `SCORECARD` changes what a row means — a conversation
  scored on thirty indicators lands in thirty groups. `callCount` still counts
  conversations, once per group.
- Time buckets are cut in the **account's** timezone, from the session; you cannot
  pass one. Accounts with no timezone are bucketed in UTC.
- Ordering may use a metric you did not select — that is how to take the top N by
  one thing and report another.

## Reading errors

Errors are masked, so an unhandled one tells you nothing by design. Deliberate
errors carry a stable `code` in `extensions` and are part of the contract:

| code | what to do |
|---|---|
| `UNAUTHENTICATED` | refresh once; if it recurs, the credentials need attention |
| `BAD_DATETIME` | a bound is missing its UTC offset |
| `RANGE_TOO_WIDE` | over 366 days — split the window |
| `BAD_RANGE` | contradictory bounds, or both of a mutually exclusive pair |
| `BAD_PAGE_SIZE` | `first` is over 100 |
| `BAD_CURSOR` | the cursor does not belong to this query — restart the walk |
| `QUERY_TOO_DEEP`, `DOCUMENT_TOO_LARGE` | simplify the document |
| `TOO_MANY_ROOT_FIELDS`, `BATCHING_NOT_SUPPORTED` | one root field, one query |
| `INTERNAL_SERVER_ERROR` | generic by design — report it, do not guess a cause |

A connection failure that is neither of these may be a sandbox with network
egress switched off, which some organisations enforce. Say that plainly rather
than retrying — it is an administrator's setting, not something to work around.

## Paging rows

`first` defaults to 50 and caps at 100. Paging is keyset: pass the previous
`endCursor` as `after` while `hasNextPage` is true. The cursor carries the sort key
only — never a filter or a scope — so it is valid only for the same query. To cover
a period longer than one window, move the `callDate` window yourself; `after` pages
within a window.

## Presenting the answer

State the window you queried, in the user's terms, before the numbers. Report what
a null means rather than printing "null" — "12 of these have not been scored" beats
a column of blanks. When `moreExist` is true, say the result was capped: a
truncated leaderboard presented as complete is the worst failure here.

Prefer a small table to prose for more than about three numbers, and show the query
you ran when the user is exploring rather than asking a settled question.

## Boundaries

**`callerNumber` is personal data** — it identifies a member of the public, not a
Convirza user. Return it when genuinely needed, do not volunteer it in summaries or
aggregates, and never write it to a file or an external service unasked. About
0.02% of calls arrive blocked, so it can be null and is not always ten digits.

Transcripts carry whatever the caller said, including things they did not intend to
share. Quote only what answers the question.

Decline to build a query whose evident purpose is to profile a named individual
caller rather than to measure call handling.
