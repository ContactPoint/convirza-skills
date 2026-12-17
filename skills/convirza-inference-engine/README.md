# Convirza Inference Engine

Answers questions about your Convirza phone calls — call volume and breakdowns,
individual call records, transcripts and recordings, AI indicator scores, scorecard
results, missed-call recovery and marketing attribution.

**This skill is read-only.** Every tool it uses reads call data and changes nothing.
That is a property of this skill, not of the connector: the Convirza MCP server also
carries tools that order tracking numbers and change where calls ring, and this skill
does not use them. See the [security notes](../../README.md#security-and-privacy) for
what decides whether those are reachable at all.

## What you can ask

You do not invoke this skill. Once the plugin is installed, Claude loads it on its own
when a question is about your call data. Just ask:

- How many calls did we get last week, and how many did we miss?
- Which campaign's calls score best on our sales scorecard?
- Who are our three lowest-scoring agents, and why?
- Which indicators drag our scores down the most this quarter?
- Has our scorecard pass rate improved month over month?
- Which calls did the AI flag as missed opportunities this month?
- Pull the ten lowest-scoring answered calls last week and let me read one.

That last one is the shape of most sessions: a number, the handful of calls behind it,
and the transcript of the one that explains it.

## Things that change what an answer means

- **If you don't name a period, you get the last 7 days.** Claude says so in the answer.
  Name the window if you want a different one.
- **Windows are UTC.** At month boundaries this moves calls between reports, so Claude
  states the window it actually queried rather than leaving you to assume.
- **A recording is a link, not audio.** Claude hands you a Convirza sign-in link that
  plays the call to whoever signs in and can already reach it. It expires in ten
  minutes; ask again for a fresh one. Claude cannot listen to it — ask about the
  transcript if you want to know what was said.
- **Caller details are masked by default.** Ask for full numbers or names when you
  genuinely need to call someone back, not to make a report look complete.
- **Groups do not roll up.** A group matches that group alone and not its children, so
  a parent's total is not the sum you might expect. Claude says which level it queried.

## What it cannot do

Said plainly, because the nearest-looking answer is worse than none:

- **Search by what was said.** You can read the transcript of a call found another way;
  you cannot filter calls by their contents.
- **Anything outside your account.** No benchmarks, no industry comparison. Scope is
  fixed by the credential you signed in with.
- **Explain a score.** Indicator scores are numbers; the reasoning behind them is not
  exposed.
- **Live calls.** This is completed-call data.
- **Upload a recording for scoring, or read SMS threads.** Neither is on this surface.

## Tools it uses

`calls_search` · `calls_get` · `calls_stats` · `calls_scored` · `calls_indicators` ·
`reports_attribution` · `reports_missed_opportunities` · `campaigns_list` ·
`account_get_overview`

All read-only. The authoritative list of what the server registers is
[`surface.json`](../../surface.json), and CI fails if this skill names anything that
is not in it.
