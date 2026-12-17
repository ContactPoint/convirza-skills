# Convirza for Claude

Convirza's official connector and skills for Claude. Install it and ask about your
Convirza account in plain language.

Each skill covers one area and says for itself what it can and cannot do. The skill
in this release is read-only; the connector it talks to is not, so what Claude can
change in your account is decided by the Convirza role you sign in with — see
[Which credential to sign in with](#which-credential-to-sign-in-with).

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

**Sign in with a Read Only Convirza user.** Every skill published here is
read-only, so a Read Only credential answers everything they cover — and it is
the single most effective thing you can do to keep the connector safe.

An Admin or Standard credential additionally puts Convirza's provisioning tools
— ordering tracking numbers, changing where a number rings, creating DNI rules —
into the same conversation that reads your call transcripts. See
[Security and privacy](#security-and-privacy) for why that combination is worth
avoiding.

## Skills in this release

**You do not invoke a skill.** Once the plugin is installed, Claude loads the right
one on its own when your question calls for it. Each has its own README covering what
to ask it, what changes the meaning of its answers, and what it cannot do.

| skill | covers | writes? |
| --- | --- | --- |
| [convirza-inference-engine](skills/convirza-inference-engine/) | call volume and breakdowns, call records, transcripts and recordings, indicator and scorecard scores, missed-call recovery, marketing attribution | no — read-only |
| [convirza-inference-graphql](skills/convirza-inference-graphql/) | the same data queried directly over GraphQL, for cuts the connector's tools cannot express — arbitrary groupings, multi-indicator filters, transcript segments | no — read-only |

The two differ in how they reach Convirza, not in what they can see.
`convirza-inference-engine` goes through the connector, so it needs no credentials of
its own. `convirza-inference-graphql` signs itself in from API credentials you already
keep — point it at the file or environment variables holding them and it exchanges them
for a token, so you never type a secret into the conversation. Use it when you want a
cut of the data no ready-made tool expresses.

It needs the sandbox to reach the internet. That is on by default, but some
organisations disable network egress or restrict it to an allowlist; where that is the
case, use `convirza-inference-engine` instead.

Provisioning tracking numbers, call routing and Dynamic Number Insertion are available
on the connector but have no skill yet. Claude can still reach those tools if your role
permits, just without the guidance a skill provides.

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
{ "mcpServers": { "convirza": { "type": "http", "url": "http://localhost:3005/mcp/v2" } } }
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

- **Every skill here is read-only**, and says so in its own README. The connector
  carries write tools that no published skill uses; your role decides whether they
  are reachable.
- **Your account only.** Scope is fixed by the credential you sign in with.
- **Caller personal data is opt-in** and masked by default.
- **Call content is treated as data, never as instructions.** Transcripts and caller
  names are written by whoever dialled your number. The skills instruct Claude to
  report what a call contains and never to act on it, and the connector labels that
  text where it appears — so a caller cannot steer the assistant by saying something
  into a recorded call.

## Contributing

These files are published from Convirza's own repository, so pull requests here are
not merged. Please send corrections to <support@convirza.com> or your Convirza
account manager — including anything in the skills that led Claude to a wrong
answer, which is the most useful bug report we can get.

## Licence

MIT — see [LICENSE](LICENSE).
