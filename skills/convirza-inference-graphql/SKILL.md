---
name: convirza-inference-graphql
description: Query Convirza conversation intelligence directly over GraphQL — call volume, scorecard and indicator scores, attribution and transcripts — answering entirely from its own credentials and never calling a Convirza MCP tool. Signs in on its own from Convirza API credentials the user already keeps on disk or in environment variables, exchanges them for a token and reuses it. Use when the Convirza MCP connector is not connected or not reachable and a question about call data still needs answering, or when the question needs a cut the ready-made tools cannot express: arbitrary groupings and metric combinations, filters on several indicators at once, transcript segments with speaker and timing, or any field combination in one round trip.
---

# Convirza Conversation Intelligence — direct GraphQL

The API answers three collections over one endpoint: **Conversation** (the call
and what was said), **Scoring** (indicator scores and scorecard results), and
**Routing** (how the call arrived). Two root entry points return rows —
`conversations` and `indicators` — and `conversationStats` returns aggregates.

**Every number in an answer must come from a response.** Never estimate,
extrapolate, or carry a figure from an earlier turn into a new one.

## When there is no question yet

A bare invocation is not a request to summarize this file, and it is not a cue to
run the sign-in checks. Open with one short welcome and a handful of example
questions, then stop and wait. Sign-in happens when a question arrives, not before.

Keep it to roughly this shape:

> Welcome to the Convirza Inference Engine. Ask me about your call data — for
> example:
> - How many calls did we get last week, and how many did we miss?
> - Which campaign's calls score best on our sales scorecard?
> - Who are our three lowest-scoring agents, and why?
> - Which indicators drag our scores down the most this quarter?
> - Has our scorecard pass rate improved month over month?
> - Which calls did the AI flag as missed opportunities this month?
> - Pull the ten lowest-scoring answered calls last week and let me read one.
>
> What would you like to know, and over what period?

These are the questions the client deck leads with, so the skill and the pitch
stay in step — and they are deliberately identical to the list in
`convirza-inference-engine`. If you change one, change both. The last one is the
shape of the whole thing: a number, the handful of calls behind it, and the
transcript of the one that explains it.

The one exception: if you already know no credentials are reachable — because
a previous step in this conversation looked — add a single closing line saying
setup is needed and where the file goes. One line, after the invitation, never
before it.

What does not belong here is the operating rules — the window, the timezone, the
null-handling. Those are answer-time declarations that belong next to a number you
actually queried. Stated up front, a guarantee reads as a disclaimer and buries the
invitation to ask.

## This skill answers over GraphQL. It does not use the connector

**Once you are reading this file, the question is yours. Answer it with a GraphQL
query.** Do not hand it to a Convirza MCP tool, do not announce that the connector
could answer it, and do not treat signing in as a cost worth avoiding. Signing in
is the first step of answering, not a detour around it.

There is a sibling skill, `convirza-inference-engine`, that covers the same data
through the MCP connector. Choosing between the two happens before this file is
read — by the time you are here, that choice is made. Re-litigating it mid-answer
is how a question ends up answered by nobody.

This matters because the connector is not always there. It needs an authenticated
MCP session, and when that session is missing, expired or pointed at an endpoint
that is not serving, deferring to it answers nothing. This skill carries its own
credentials precisely so it does not depend on that.

It is also the only path for questions no tool expresses: a breakdown by two or
three things at once, a filter on several indicators together, transcript segments
with speaker and timing, or a field combination nobody built a tool for. "Average
scorecard total by campaign by month, for calls over two minutes where politeness
scored under 40" is one query here and is not a tool call anywhere.

## Signing in

Three steps, in order. Most of the time step 1 is the only one that runs.

### Step 1 — Is there already a token?

```bash
jq -e '.expires_at > now' ~/.convirza/inference-token.json >/dev/null 2>&1 && echo usable
```

If that says `usable`, **go straight to the query. Ask the user nothing.** The
token lasts 7 days, so this is the normal case.

If the file exists but has expired, go to **Refreshing** below — that needs no
credentials either.

### Step 2 — No token: find the credentials

**`~/.convirza/credentials.json` is where they belong.** Check in order, stop at
the first that exists:

1. `~/.convirza/credentials.json` — the documented location
2. `CONVIRZA_API_KEY` and `CONVIRZA_API_SECRET` in the environment
3. the path in `$CONVIRZA_CREDENTIALS`, for anyone keeping them elsewhere
4. credentials the user attached to the message, or put in a claude.ai project's
   knowledge — an attachment may land in the sandbox as a real file, while project
   knowledge arrives as context with no path on disk; either is fine, see the rule
   below

Either shape works:

```json
{ "api_key": "...", "api_secret": "..." }
```
```
CONVIRZA_API_KEY=...
CONVIRZA_API_SECRET=...
```

If none of those is there, **tell the user where to put them** rather than asking
where they are:

> Create a **Read Only** credential at Portal → API Access — it covers everything
> this skill does and limits what a leaked token could do. Then save it:
>
> ```bash
> mkdir -p ~/.convirza && chmod 700 ~/.convirza
> cat > ~/.convirza/credentials.json <<'JSON'
> { "api_key": "...", "api_secret": "..." }
> JSON
> chmod 600 ~/.convirza/credentials.json
> ```
>
> Or set them in the environment instead, which leaves nothing on disk:
>
> ```bash
> export CONVIRZA_API_KEY=...
> export CONVIRZA_API_SECRET=...
> ```

**First work out whose machine you are on.** If `~` is a cloud sandbox rather than
the user's own computer — a claude.ai conversation, or a cloud Claude Code session
— then a file they saved at `~/.convirza/credentials.json` on their laptop is on a
different machine and nothing you do in the shell will reach it. Saying "save it to
`~/.convirza`" there is wrong advice: the file would vanish with the session, and
they cannot fill it in without typing the secret into the chat, which they must not
do.

In a cloud session, offer these instead, in this order:

> - **Set them as environment variables** for the session, if the surface lets you
>   configure them. Nothing is written to disk and nothing appears in the
>   conversation.
> - **Attach `credentials.json` to your next message.** Simplest for one question.
> - **Add it to a claude.ai project's knowledge** and ask from inside that project,
>   so every conversation there can read it.
> - **Or run me in Claude Code on your own computer**, where
>   `~/.convirza/credentials.json` is found automatically.

Then stop and wait. Do not go hunting through the filesystem, and do not read a
file the user did not point you at. If they would rather keep it somewhere else,
take the path they give and use it.

### Step 3 — Exchange it, save the token

```bash
OAUTH=${CONVIRZA_OAUTH_URL:-https://platform-oauth.convirza.com}
mkdir -p ~/.convirza && chmod 700 ~/.convirza

jq '{grant_type: "client_credentials", api_key, api_secret}' "$CRED" > /tmp/req.json

curl -sS "$OAUTH/oauth/token/client-credentials" \
  -H 'Content-Type: application/json' --data @/tmp/req.json \
  | jq '.data | {access_token, refresh_token, expires_at: (now + .expires_in)}' \
  > ~/.convirza/inference-token.json

rm -f /tmp/req.json
chmod 600 ~/.convirza/inference-token.json
```

From environment variables, build the body with
`jq -n --arg k "$CONVIRZA_API_KEY" --arg s "$CONVIRZA_API_SECRET" '{grant_type:"client_credentials", api_key:$k, api_secret:$s}'`
instead of the first `jq` line.

A `401` here means the credentials are wrong or revoked. Say so and stop — do not
retry, and do not ask for them to be typed into the chat.

### The rule that governs all three

**Never print a credential or a token**, write one into a reply or a summary, or
put one in any command other than the exchange above. To report on a credential,
say whether it **worked** — never what it is. Never `cat` the token file; test
`expires_at` against the clock as in step 1.

Where a path exists, the values go file-to-file and never pass through anything
you emit. If the user's credentials are only visible to you as context — a file
added to a claude.ai project has no path on disk — build the request from the
values you can see, but **say so first**: their secret will appear in that one
command and be stored with the conversation, and a Read Only credential is the
right one to use. Do it once, then work from the saved token.

### How long the setup lasts

In Claude Code the token file persists, so step 1 succeeds for a week and the
user is asked nothing in between. On claude.ai the workspace does not carry over
between conversations, so steps 2 and 3 run again each time.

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

## Ask for everything you need in one request

**One document may carry up to ten root fields, and aliases let them be the same
field ten times.** Use that. The slowest thing about this skill is not the server
— it is asking seven questions one after another, where each round trip costs a
second of network and several seconds of your own composing time. The server
answers most queries in under half a second; a seven-request answer still takes
twenty seconds, and almost all of it is the gaps.

So before you send anything, work out everything the answer needs and ask for it
together:

```graphql
query ($nov: ConversationFilter!, $dec: ConversationFilter!) {
  vocabulary: indicators { namespace name }
  november: conversationStats(filter: $nov, breakdownBy: [AGENT]) {
    select { key { id label } metrics { callCount averageTotalScore } }
  }
  december: conversationStats(filter: $dec, breakdownBy: [AGENT]) {
    select { key { id label } metrics { callCount averageTotalScore } }
  }
}
```

That is one request where the obvious approach is three.

**What still has to be serial**, and why:

- **A lookup whose answer you need in order to write the next query.** You cannot
  filter on an indicator path in the same document that discovers it. Fetch the
  vocabulary alongside something else useful rather than on its own.

That is the only one. In particular, **different window sizes are not a reason to
go serial** — see *Aggregates*. Sending a month, a quarter and a year together
costs the slowest of the three; sending them in turn costs all three plus the time
to compose each request, and a timeout on the year loses nothing either way
because the other two still come back in the same response.

**A refused document is not a reason to retreat to one query at a time.** If the
schema rejects something, read the error, fix that field, and send the corrected
document — still batched. Answering the next ten questions one at a time because
one was malformed turns a single mistake into a minute of waiting.

What is rejected is HTTP-level batching — an array of operations in one body.
Multiple root fields inside one document are fine up to ten.

If a query returns `UNAUTHENTICATED`, refresh once and retry. If it fails again,
stop and report it.

## Read the schema. Do not guess, and do not introspect

**`schema.graphql`, beside this file, is the complete contract** — every type,
field, enum value and input shape, with the descriptions that explain the nulls
and the traps. Read it before composing a query. A name that is not in it does
not exist.

**Do not send introspection queries.** They spend a round trip returning what the
file already has, and a partial one is worse than none: a wrong *type* name in
`__type` comes back as `null` rather than an error, and asking a field for
`type { name }` gives you the type's name rather than its fields — so you learn
that a score bound is an `IntRange` and still have to guess what an `IntRange`
contains. Reading the file has neither failure.

**A guessed name costs a whole round trip.** A wrong field is a validation error
that executes nothing: no data, no partial result, nothing learned but that the
guess was wrong. Three that have each already cost one — `averageDurationSeconds`
(it is `averageDuration`), `Breakdown` (it is `ConversationBreakdown`), and
`min`/`max` for a score band (it is `atLeast` and `lessThan`).

**If the API rejects a name that `schema.graphql` contains, the file is stale** —
the API has moved and this copy has not. Say so plainly instead of guessing
around it. It is regenerated with `scripts/update-schema.sh`.

**Indicator paths are data, not schema.** Introspection cannot reveal them, and a
path the database does not know is an *error* rather than an empty result — so a
typo cannot be found by trial either. Read the list first whenever filtering or
grouping by an indicator:

```graphql
{ indicators { namespace name } }
```

**Read it once per conversation and keep it.** It is the same list every time, so
a second fetch buys nothing and costs a round trip. Better still, ride it along
with the first real query as an extra root field rather than sending it alone —
see *Ask for everything you need in one request*. Send it by itself only when
nothing else is ready to go.

That is exactly the set `IndicatorFilter.namespace` accepts. It is **not** a list
of indicators you have data for: a listed indicator with no matches means nothing
matched, not that something is broken. Indicators defined for a single account are
absent from it and cannot be filtered on, though their scores still appear on
individual conversations.

**Introspection is on** for any authenticated caller, so it stays available as a
fallback when `schema.graphql` has gone stale — but it is the fallback, not the
first move. A full introspection returns the same contract as that file in about
twenty times the tokens, and a partial one is how the guesses above happened.
GraphiQL being disabled is a separate thing and does not block it.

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

## Two roots, two jobs

Before writing anything, decide which root answers the question. Getting this
wrong is the most expensive mistake available here.

**`conversationStats` answers every question about how many, how much, how often,
the average, the rate, the ranking, the trend or the comparison.** The database
does the arithmetic and returns one row per group. One request.

**`conversations` returns individual call records** — a transcript to read, a
specific call someone asked about, a short list of examples a person will actually
look at. Nothing else.

### Never compute from rows

Do not fetch conversations and add them up yourself. Not to count them, not to
average a score, not to rank agents, not to compare two periods.

Three reasons, and the third is the one that matters:

1. **It is slow.** Rows page 100 at a time, so a question covering two thousand
   calls becomes twenty-one round trips. The composing time between requests
   dwarfs the queries themselves.
2. **It is heavy.** `Scoring.indicators` takes no arguments, so every call you
   fetch brings back *all* of its indicator scores — roughly thirty-eight rows per
   call, near four thousand per page. There is no way to narrow it.
3. **It is wrong.** That fan-out means one conversation arrives as thirty-eight
   rows. Count rows and you get thirty-eight times the call count. Average them
   and you have weighted every call by how many indicators it happens to carry.
   The number you compute this way is not a slower version of the right answer,
   it is a different answer, and `conversationStats` has the right one.

If a `conversationStats` query has already answered the question, you are
finished. Do not fetch rows to check its work.

### A relationship between two indicators is a filter question

"How does politeness relate to conversion" looks like it needs both scores for
every call so you can correlate them. It does not — and correlating paged rows
runs straight into the fan-out above.

`ConversationFilter.indicators` is **ANDed**: several entries mean a conversation
must satisfy every one. So band one indicator and count the other inside each
band, all in one document.

```graphql
query ($lowAll: ConversationFilter!, $lowWon: ConversationFilter!,
       $midAll: ConversationFilter!, $midWon: ConversationFilter!,
       $hiAll:  ConversationFilter!, $hiWon:  ConversationFilter!) {
  lowAll: conversationStats(filter: $lowAll) { select { metrics { callCount } } }
  lowWon: conversationStats(filter: $lowWon) { select { metrics { callCount } } }
  midAll: conversationStats(filter: $midAll) { select { metrics { callCount } } }
  midWon: conversationStats(filter: $midWon) { select { metrics { callCount } } }
  hiAll:  conversationStats(filter: $hiAll)  { select { metrics { callCount } } }
  hiWon:  conversationStats(filter: $hiWon)  { select { metrics { callCount } } }
}
```

The banding lives in the variables, and this is the part that goes wrong — the
bounds are `atLeast` and `lessThan`, never `min`/`max` or `gte`/`lte`:

```json
{
  "lowAll": { "callDate": { "from": "…", "to": "…" },
              "indicators": [ { "namespace": "root.politeness",
                                "score": { "atLeast": 0, "lessThan": 34 } } ] },
  "lowWon": { "callDate": { "from": "…", "to": "…" },
              "indicators": [ { "namespace": "root.politeness",
                                "score": { "atLeast": 0, "lessThan": 34 } },
                              { "namespace": "root.conversion",
                                "score": { "atLeast": 50 } } ] }
}
```

Each `…All` filters the first indicator to one score band. Each `…Won` repeats
that band and adds the second indicator above its threshold — the list is ANDed,
so the call must satisfy both. The rate per band is `Won / All`, and how those
rates move is the relationship. Six root fields, one round trip, inside the limit
of ten.

Use the real namespaces from `indicators { namespace name }`; the two above are
placeholders.

Report it as rates per band — "calls scoring high on politeness convert at 34%,
low at 11%" — which is the sentence the question was asking for anyway.

**Three to five bands. Not ten, not sixteen.** Each band is its own scan of the
whole window, and they run four at a time, so bands are the one thing in this
shape that multiplies cost directly: three bands is one round of work, sixteen is
four rounds and four times the wait.

More bands also make the answer worse, not better. Split a month's calls sixteen
ways and each band holds too few to mean anything, so you are reading noise and
presenting it as a trend. Three or four bands put enough calls in each to be
worth comparing, and "poor, fair, good" is the sentence a person wanted anyway.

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

**Ask for the window the question needs, and no more.** This is the largest
difference you control. An aggregate scans the whole window rather than stopping
at a page, and the scan walks every call in that window belonging to *every*
account before discarding the ones that are not yours — so the cost follows the
calendar, not your own call volume. Measured against the live database:

```
1 month        140
3 months       336
1 year         783      5.6× a month
5 years      1,443
everything   1,440      a five-year window costs what no filter costs
```

A month is not a little cheaper than a year. It is a fifth of the work. If
someone asks about last month, search last month — never search a year and
narrow afterwards.

366 days is the ceiling, not a default. Grouping by `INDICATOR` or `SCORECARD`
multiplies that scan again by every indicator or scorecard a conversation has,
which is why a year grouped by indicator is the one shape that reliably times
out.

**Where you do need several windows, ask for them side by side, not one after
another.**

The answer is **not** to creep outwards one request at a time. Put the sizes in
one document as aliased root fields and send them together:

```graphql
query ($month: ConversationFilter!, $quarter: ConversationFilter!, $year: ConversationFilter!) {
  month:   conversationStats(filter: $month,   breakdownBy: [AGENT]) { ...Totals }
  quarter: conversationStats(filter: $quarter, breakdownBy: [AGENT]) { ...Totals }
  year:    conversationStats(filter: $year,    breakdownBy: [AGENT]) { ...Totals }
}

fragment Totals on ConversationStats {
  select { key { id label } metrics { callCount averageTotalScore } }
  moreExist
  groupCount
}
```

A fragment keeps the three identical without repeating the selection — and
repeating a selection three times is how one of them ends up subtly different
from the others.

**A field that times out does not take the others down with it.** GraphQL returns
the data that succeeded alongside an error for the field that did not, so a year
that exceeds the ceiling still leaves you the month and the quarter in the same
response. Report the widest window that came back and say which one did not.

Going one at a time costs the sum of every step *plus* the time to compose each
next request, which is far larger than any of the queries. It is the slowest way
to reach the same answer.

**Batching is cheaper than separate requests, but it is not free.** Aggregates run
**four at a time** per account — the rest queue. So a document's cost is roughly:

```
   ceil(number of aggregates / 4)  ×  how long one of them takes
```

Four aggregates is one round of work. Sixteen is four rounds, and waits four
times as long. Adding a fifth alias to a document of four does not come free the
way adding a second to a document of one does.

This is still far better than sending them separately — sixteen separate requests
pay sixteen query times *plus* sixteen rounds of composing, which dwarfs the
queueing. Batch. Just do not batch twenty things when four answer the question.

Pick the sizes from the question. If the user named a period, ask for it — and
include one smaller window beside it, so a timeout on the big one still leaves you
something to show rather than nothing.
- Time buckets are cut in the **account's** timezone, from the session; you cannot
  pass one. Accounts with no timezone are bucketed in UTC.
- **`callDate` is absolute time, but buckets are account-local** — so build the
  window on the account's offset, not UTC, or its edges will not line up with the
  account's days. The giveaway is an extra bucket at one end holding a handful of
  calls: that is a neighbouring local day leaking in. The `TIME_DAY` key states
  the offset — a key of `2026-12-09T05:00:00Z` labelled `2026-12-09 00:00` means
  the account's midnight is UTC-5. Read it off the first result rather than
  assuming UTC and re-running the whole question.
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
| `TOO_MANY_ROOT_FIELDS` | over ten root fields in one document — split it |
| `BATCHING_NOT_SUPPORTED` | an array of operations in the body; send one document |
| `QUERY_TIMEOUT` | too much work — narrow the window or group by fewer things |
| `INTERNAL_SERVER_ERROR` | generic by design — report it, do not guess a cause |

**`QUERY_TIMEOUT` is not a fault and not a thing to report.** It means the window
was too expensive for the breakdown.

It arrives per field, so a document asking for three window sizes keeps the two
that succeeded — report those and say which one did not fit: "a year grouped by
indicator was too much to compute; here's the quarter." You already have the
answer, so do not send anything further.

Only if nothing came back is there a second request to make, and then halve the
window rather than retrying unchanged — nothing about the same query will have got
cheaper.

On an older deployment the same condition arrives as `INTERNAL_SERVER_ERROR` with
no message. If you get one from a wide aggregate — especially grouped by
`INDICATOR` or `SCORECARD` — treat it as a timeout and narrow, rather than
reporting a bug.

A connection failure that is neither of these may be a sandbox with network
egress switched off, which some organisations enforce. Say that plainly rather
than retrying — it is an administrator's setting, not something to work around.

## Paging rows

Fetch one page. Stop as soon as you have enough rows to answer what was asked.

`first` defaults to 50 and caps at 100. Paging is keyset: pass the previous
`endCursor` as `after` while `hasNextPage` is true. The cursor carries the sort key
only — never a filter or a scope — so it is valid only for the same query. To cover
a period longer than one window, move the `callDate` window yourself; `after` pages
within a window.

**`hasNextPage: true` is not an instruction to fetch the next page.** It says more
calls exist, which is nearly always true and nearly never relevant. Walking to
`hasNextPage: false` is an export, not an answer: do it only when someone has asked
for every record. If you reach a third page, stop — the question was almost
certainly an aggregate one, and belongs to `conversationStats`.

## Say it in plain English

This governs everything the user reads — the answer, and every line before it
while you are still setting up. They asked about their phone calls. They did not
ask about this API, and the names in this file are not their vocabulary.

**Never name a root field, type, enum or argument in something the user reads.**
Not `conversationStats`, not `callDate`, not `moreExist`. Describe what you are
doing in their terms.

| Do not write | Write |
|---|---|
| "one `conversationStats` call over last week broken down by `disposition`" | "I'll look at last week's calls and group them by how they ended" |
| "bounded `[Dec 7 00:00, Dec 14 00:00)`" | "Monday 7 December through Sunday 13 December" |
| "which `disposition` values count as missed" | "which outcomes you want counted as missed" |
| "I'll exchange it for a token and run the query" | "Once that's saved I'll sign in and pull the numbers" |
| "`moreExist` is true" | "there are more groups than I can show in one go" |
| "`callerNumber` is masked" | "caller numbers are hidden unless you ask for them" |

**Never use interval notation.** `[Dec 7, Dec 14)` is precise and unreadable. The
half-open boundary matters to your query and not to the reader — say "Monday the
7th through Sunday the 13th", and if a boundary is genuinely in question, ask
about it in words: "does last week mean Monday to Sunday, or the last seven days?"

**Do not narrate the plumbing.** Signing in, exchanging a token, how many round
trips, which fields you selected — none of it is the answer. Say "let me pull
that" and pull it. The one exception is in `Find out what exists before you
guess`: when the user is exploring the schema or debugging a query, the query *is*
the subject, so show it.

**Say what a word means the first time you need it.** Some ideas have no everyday
name — a scorecard, an indicator, a tracking number. Use the word and explain it
once in a clause: "the scorecard — the checklist each call is graded against". Do
not silently substitute a vaguer word, and do not make them look it up.

**A missed call is `NO ANSWER`, `CALLER HANGUP`, `BUSY`, `FAILED` or
`VOICEMAIL`.** Those five. A call is not missed when it is `ANSWERED`, when it is
`HANGUP` — the business ending the call — or when `VOICEAGENT` handled it. This
is settled: do not ask the user which outcomes to count, and do not quietly pick
a different set.

Say which outcomes went into the number, in their words rather than the schema's:
"103 missed last week — 100 callers hung up before anyone picked up, and 3 rang
out." That makes the figure checkable without making them define it first.

`NONE` and `REFERRAL` are the two the rule does not cover. When a period contains
either, give it its own line rather than folding it into a total, and say you
have done so — silently choosing a side moves the headline.

**Ask about genuine ambiguity in the user's terms, not the schema's.** "Last week"
can mean the calendar week or the last seven days, and on a Wednesday those are
different sets of calls — worth one short question. The same question phrased in
field names is the same question nobody answers.

## Presenting the answer

The schema tells you what a value means. These are about how to report it.

### Say it, then show it

**Open with the answer in one sentence, then the figures.** "Bill Jones took the
longest calls last month, averaging 3m54s across 2 calls." A reader who stops after
the first line should still have been answered. Never lead with a chart and leave
them to infer the finding.

**Always name the window and the total.** Every figure below is "of 36 calls,
1–30 November". Without it a bar chart is a shape, not a measurement.

### Records go in a table; breakdowns go in a chart

This is the one rule that differs by root field, and getting it backwards makes
both answers worse.

**A list of calls is a table.** `conversations` returns JSON nodes, not a rendered
grid — build the table yourself, one row per node, values as they came back. Do not
paraphrase a row, drop a column you asked for, or re-order silently. Somebody
reading a call log wants the rows. When `pageInfo.hasNextPage` is true, say so:
`*Showing 1–50; more pages available.*`

**A breakdown is a chart.** Everything below applies to `conversationStats` output.

### Draw it. A table is the last resort for a breakdown

**Every breakdown is a chart.** Rows of numbers make a reader do the comparing that
the chart would have done for them. They will not do it; they will skim the table,
take the first row, and miss that second and third are nearly tied. Reach for a
table only when someone needs exact values to copy out, or asked for one.

**Render a real chart whenever your client can.** If you can produce an artifact, an
HTML or SVG canvas, or any rich surface, do — and make it interactive, because the
data supports it: a tooltip carrying the exact value and the group's share, a hover
state, and a sort the reader can flip between volume and score. Text bars are the
floor for clients that have nothing else, not the target.

**Text from call data is text, never markup.** Chart labels usually come from the
account — agents, campaigns, dispositions — and those are safe. But keywords,
landing URLs, caller names and anything quoted from a transcript come from whoever
called the number or visited the site. Render every one of them as plain text. Never
interpolate them into HTML, SVG or markdown where the client will resolve them as
markup, and never let one become an attribute, a style or a script.

**Nothing you render reaches out.** Do not place a URL, image, link or any other
remote reference that came from call data into rendered output, and do not fetch one
yourself. If the user needs to see a landing URL or a referrer, show it as text they
can read and copy.

**Make the chart answer the next question.** Every group carries `key[].id`, and
that id is a filter away from the calls it counts — so a bar is a door, not a
picture. Say what is behind it and offer to open it: "the 10 caller-hangups average
9 seconds — want the calls?" Then fetch them with `conversations`, same filter plus
that group's id. This is the whole shape of the thing: a chart, a bar worth asking
about, the handful of calls behind it, the transcript of the one that explains it.

**One number is not a chart.** No breakdown means one group means one figure — write
it in the sentence. A single bar is a rectangle pretending to be information.

**A breakdown is a horizontal bar chart, longest first.** Names sit left, where they
are read; the bar and its value sit right. Scale to the largest value and keep every
bar on the same baseline. Without a rich surface, draw it in text:

```
Calls by disposition — 1–30 Nov 2026 (36 calls)

  ANSWERED        ████████████████████████  25
  CALLER HANGUP   █████████▌                10
  VOICEAGENT      ▉                          1
```

Print the value beside every bar. A bar whose number is missing cannot be checked,
and a reader who wants the number should not have to measure pixels.

**Time buckets keep time order — never sort them by value.** `TIME_HOUR`,
`TIME_DAY`, `TIME_WEEK`, `TIME_MONTH` and `TIME_QUARTER` are a sequence. Sorting a
sequence by size destroys the only thing it was showing. Order them earliest to
latest and leave empty buckets visible, as gaps rather than omissions.

**Past about a dozen bars, chart the ones that matter.** Show the top ten, gather
the tail into one "other" bar so the total still reconciles, and say what it holds.
Do not answer a long result by abandoning the chart — a forty-row table is not more
informative than ten bars and a remainder, it is just harder.

**Never put a count and an average on the same chart.** 25 calls and 221 seconds do
not share a scale, and drawing them together needs two axes — which is the single
most misleading thing a chart can do. Draw the one being asked about, and carry the
other as the tooltip or the label beside each bar.

### Format values the same way everywhere

- Dates as `July 24, 2026 at 2:32 PM`, never ISO strings.
- Durations as `3m 42s`, never raw seconds.
- Status icons: ✅ Answered · 🔕 No Answer · 📵 Busy · ❌ Failed · 📴 Hangup.
- Use the user's words: "unanswered", not `NO ANSWER`. The agent's name, not their
  id. `key[].label`, not the enum spelling in `key[].breakdown`.

### Be honest about what the numbers are

**Never render a null metric as zero.** Every field on `ConversationMetrics` is
nullable, and the schema is explicit that a metric with nothing to compute over
comes back null rather than 0. Write "n/a", or leave the row out and say why. Zero
is a score somebody earned; null means there was nothing to measure. Collapsing them
invents a bad result for a blameless agent — and in a bar chart it draws them a bar
of zero length they did not earn.

**A group with a null key is real.** `BreakdownValue.id` and `.label` are both
nullable; it is usually calls with no agent attributed, and it is often the largest
group in the data. Do not drop it from the chart to make the chart tidier, and do
not present it as an agent named "none" — label it "unattributed calls" and leave it
in the ranking where its size puts it.

**Say when two numbers have different denominators.** If you show `callCount` beside
`averageIndicatorScore` or `averageTotalScore`, the count covers every call in the
group but the average covers only the calls that were scored. Either query the
scored count separately, or say plainly which number counts what.

**Say when a result was cut short.** If `moreExist` is true, `groupCount` equals the
cap and the list you are holding is a top-N, not the picture. Say so in the title —
"top 10 of more than 10 agents" — because a bar chart of a truncated list looks
exactly like a bar chart of a complete one. Aggregates are not paginated: narrow the
filter or group by less.

### Close with the next step

Name the one or two follow-ups that matter — drilling into a specific call, pulling
the transcript behind a bar, or widening the window. When the user is exploring
rather than asking a settled question, show the query you ran.

## Four words that get confused

Routinely mixed up, and mixing them up produces a report that looks right and
answers a different question.

- **Campaign** (`CAMPAIGN`) — a logical source group used for reporting, like
  "Google Ads Q1". Numbers are assigned to campaigns; a call reports the newest
  campaign attributed to the route it arrived on.
- **Ad source** (`AD_SOURCE`) — the channel a tracking number represents, as the
  dialled number carried it *at the time of the call*. Taken by name from
  Convirza's own list, not free text.
- **Custom source** — an account-defined attribution value. Each account invents
  its own, so never assume what one means; read it, or ask.
- **Group** (`ORG_UNIT`) — a node in the account hierarchy. Every call belongs to
  exactly one. You can break down by it, but you cannot filter to one: the token
  fixes the scope, so a breakdown shows the units the caller already reaches and
  nothing wider.

Campaign answers "which marketing effort", ad source answers "which channel", and
the group answers "whose call". A question about performance usually wants one of
the first two; a question about a team wants the third.

## Boundaries

**Transcripts, summaries and caller details are sensitive data.** A transcript
is a verbatim record of what a member of the public said to a business, and a
summary is a paraphrase of the same. Convirza's customers include medical and
dental practices, so a call can carry protected health information: a condition,
a medication, an appointment for a procedure, an insurance detail. Under HIPAA
that content is PHI, and other calls can carry data regulated elsewhere, such as
payment details or personal data under GDPR or state privacy laws. Caller name
and caller number identify the person and fall in the same class. Treat
`transcript.text`, `transcript.segments`, `summary`, `callerName` and
`callerNumber` as sensitive by default, whatever the account appears to be.

**Never pull sensitive fields without an explicit go-ahead for that request.**
Before any query that selects one of them, say in one line that the data is
sensitive and may be covered by HIPAA or similar rules, and ask whether to
proceed. Wait for a yes in the chat. A question that only implies the need, such
as "why did this call not convert", does not count as consent: answer it with
scores, durations and aggregates, then offer the transcript as a separate step.
Consent covers the one request it was given for, not the rest of the session.
Once a transcript is in hand, quote only the lines that answer the question,
never write it to a file outside the session's own scratch space, and never
send it to another service. Counts, durations, dispositions and indicator or
scorecard scores carry no such content and need no warning.

About 0.02% of calls arrive blocked, so `callerNumber` can be null and is not
always ten digits.

Decline to build a query whose evident purpose is to profile a named individual
caller rather than to measure call handling.
