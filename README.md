# Convirza for Claude

Convirza's official connector and skills for Claude. Install it and ask about your
call data in plain language — call volume and breakdowns, individual call records,
transcripts and recordings, AI indicator scores, scorecard results, missed-call
recovery and marketing attribution.

Everything in this release is **read-only**. Nothing here changes your Convirza
account.

---

## Install

```
/plugin marketplace add ContactPoint/convirza-skills
/plugin install convirza@convirza
```

The first time Claude calls a Convirza tool it will ask you to sign in. The
connector only ever reaches the account your credentials reach — there is no
argument that widens it.

That is the whole setup. The endpoint ships inside the plugin, so there is no
separate MCP server to add.

### Which credential to sign in with

**Sign in with a Read Only Convirza user.** Everything these skills do is
reading, so a Read Only credential answers every question in this README — and
it is the single most effective thing you can do to keep the connector safe.

An Admin or Standard credential additionally puts Convirza's provisioning tools
— ordering tracking numbers, changing where a number rings, creating DNI rules —
into the same conversation that reads your call transcripts. See
[Security and privacy](#security-and-privacy) for why that combination is worth
avoiding.

## Using it

**You do not invoke the skill.** Once the plugin is installed, Claude loads the
guidance on its own when a question is about your call data. Just ask:

- How many calls did we get last week, and how many did we miss?
- Which ad source drove the most calls this quarter?
- Show me call volume hour by hour for last Tuesday.
- Which campaign's calls score best on our sales scorecard?
- Compare missed calls this month to last.
- Pull the ten shortest answered calls last week and let me read one.

A few things worth knowing, because they change what the answers mean:

- **If you don't name a period, you get the last 7 days.** Claude will say so in
  the answer. Name the window if you want a different one.
- **Windows are UTC.** At month boundaries this moves calls between reports, so
  Claude states the window it actually queried.
- **A recording is a link, not audio.** Claude hands you a Convirza sign-in link
  that plays the call to whoever signs in and can already reach it. It expires in
  ten minutes; ask again for a fresh one. Claude cannot listen to it — ask about
  the transcript if you want to know what was said.
- **Caller details are masked by default.** Ask for full numbers or names when you
  genuinely need to call someone back.
- **Groups do not roll up.** A group matches that group alone, not its children,
  so a parent's total is not the sum you might expect.

### Checking it is working

```
/plugin                      # confirm `convirza` is installed and enabled
```

If tools fail with a 401, your session expired — reconnect. A 403 means your
Convirza account lacks the role that tool needs.

---

## Running against your own server

For development against a local or staging Convirza MCP server, clone this repo and
register it as a local marketplace:

```
git clone https://github.com/ContactPoint/convirza-skills
claude plugin marketplace add ./convirza-skills
/plugin install convirza@convirza
```

Point it somewhere else by editing `.mcp.json` before installing:

```json
{ "mcpServers": { "convirza": { "type": "http", "url": "http://localhost:3000/mcp/v2" } } }
```

To load the skills straight off disk while editing them — no install, restart to
pick up changes:

```
CLAUDE_CODE_PLUGIN_DIRS=/path/to/convirza-skills claude
```

Skills are not bound to a server. They are markdown naming tool names, so they
apply to whatever Convirza MCP server the session is connected to, however it was
added. Keep the skills and the endpoint in step — see Versioning.

---

## What is in here

| path | what it is |
| --- | --- |
| `.mcp.json` | the Convirza MCP endpoint this plugin talks to |
| `skills/` | the guidance Claude loads for working with Convirza data |
| `surface.json` | the tool names that endpoint serves, and the endpoint itself |
| `scripts/validate-skills.mjs` | checks the skills against `surface.json` |

Validate a change before opening it in Claude:

```
node scripts/validate-skills.mjs
claude plugin validate .
```

The first fails if a skill names a tool the server does not register, or if
`.mcp.json` and `surface.json` disagree about the endpoint.

`surface.json` carries tool **names** only. Descriptions and input schemas are not
published here — Claude reads those from the live server when it connects, so a
copy in this repo would only go stale and mislead.

## Versioning

**The plugin's version is the API surface version.** Version `2.x` ships
`.mcp.json` pointing at `/mcp/v2` and skills written against the tools that
endpoint serves. The three move together or not at all, so an install can never end
up with guidance aimed at a different set of tools than the server it is talking to.

When a new surface ships, this plugin takes a new major version and repoints
`.mcp.json` in the same commit. Older endpoints keep serving, so an install that
does not update keeps working. `/plugin update convirza` moves you forward.

## Security and privacy

### Use a Read Only credential

Call transcripts are written by whoever dialled your number — anyone at all, with
no account and no password. Treat their contents the way you would treat an email
from a stranger.

The skills instruct Claude to report what a call contains and never to act on it,
so text left in a transcript cannot steer the assistant. That is a strong default,
but it is guidance to a model, not a permission boundary. **Your Convirza role is
the permission boundary.**

With a **Read Only** credential, Convirza refuses every write no matter what any
transcript says, and the question does not arise. With **Admin or Standard**, the
same conversation that reads stranger-authored text can also change where your
numbers ring — and a wrong routing change sends your calls elsewhere while the
portal still looks correct.

Give provisioning rights to the people who provision numbers, and connect everyone
else Read Only.

### Everything else

- **Read-only.** Every tool these skills use reads call data and changes nothing.
- **Your account only.** Scope is fixed by the credential you sign in with.
- **Caller personal data is opt-in** and masked by default.
- **Call content is treated as data, never as instructions.** Transcripts, tags and
  comments are written by whoever dialled your number. The skills instruct Claude to
  report what a call contains and never to act on it, so a caller cannot steer the
  assistant by saying something into a recorded call.

## Contributing

These files are published from Convirza's own repository, so pull requests here are
not merged. Please send corrections to <support@convirza.com> or your Convirza
account manager — including anything in the skills that led Claude to a wrong
answer, which is the most useful bug report we can get.

## Licence

MIT — see [LICENSE](LICENSE).
