# YourAIbrief

### The AI news worth knowing, before your coffee cools.

**Live now:** [https://www.youraibrief.com](https://www.youraibrief.com)

## What is YourAIbrief?

AI moves fast, and keeping up usually means checking a dozen sites and newsletters. YourAIbrief reads them for you and sends one short, ad-free brief at the hour you pick, explained for people who build with AI or who just want to keep up.

## What you get

**Today's edition, free on the site**
The homepage is the day's edition, laid out like a newspaper front page: The Big One, the top stories in sections, a Lightning Round of one-liners, and the term, tool and quiz of the day. Switch between **Keeping up** and **Builders**, and between **Skim**, **Read** and **Dive** lengths. Every past day stays at `/brief/YYYY-MM-DD`, listed under Past editions.

**A brief that fits you**
Pick who it is written for, how long it is (Skim, Read or Dive), which topics you want more or less of, and the hour it lands, daily, weekly or monthly, in your own timezone.

**Trusted sources, less noise**
Stories come from about 30 outlets and lab blogs, such as TechCrunch, The Verge, MIT Technology Review, Ars Technica, OpenAI and Google DeepMind, plus well-voted Hacker News stories. Sponsored posts are filtered out, and a story covered by several outlets names them under "Also covered by".

**Short lines that say why it matters**
Each story gets a one-line "Why it matters", with a builder's version for Builders. Opinion pieces can carry "The other side", the only part labelled as written by AI.

**Sign in with a code**
Enter your email and type the six-digit code we send. There is no password to remember.

**Your brief, on one page**
Change any setting and it saves as you go. Take a break, read past briefs, change your email address or delete your account. Unsubscribe and the one-tap links in each email work without signing in.

**A newspaper look, day or night**
Warm newsprint, ink and one red, with a night edition that follows your device. A link to a day shared in a chat app shows that day's front page.

## How it works

1. A scheduled job runs every hour. It reads the sources, groups headlines that report the same news, and saves today's edition.
2. Claude writes the short lines (why it matters, the number, the other side) in a batch, and once a day the term, tool and quiz.
3. Each reader whose hour has come gets a brief built from their settings. It is saved to their past briefs and emailed.
4. Opens and clicks are counted per brief, and the thumbs-up and thumbs-down links in each email tune the next one.

## Built with

- **App:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- **Data:** Prisma 7 and PostgreSQL on Supabase
- **Sign-in:** NextAuth with emailed codes
- **Email:** Resend
- **Writing:** the Claude API (Message Batches)
- **Scheduling and limits:** Upstash QStash for the hourly run, Upstash Redis for rate limits
- **Hosting:** Vercel

The look and its pieces are described in [DESIGN.md](DESIGN.md), and the words the project uses in [GLOSSARY.md](GLOSSARY.md).

## Run it locally

You will need Node.js 22, a PostgreSQL database and a Resend account.

```bash
git clone https://github.com/Siddhanta22/yourAIbrief.git
cd yourAIbrief
npm install
```

Create a `.env` file with these variables. Point it at a local or test database, never the production one.

| Variable | What it is |
|---|---|
| `DATABASE_URL` | PostgreSQL, pooled (e.g. Supabase on port 6543 with `?pgbouncer=true`) |
| `DIRECT_URL` | The same database, direct (port 5432), for Prisma |
| `NEXTAUTH_URL` | The site's address: `http://localhost:3000` locally |
| `NEXT_PUBLIC_APP_URL` | The public address for canonical links and the sitemap; defaults to `NEXTAUTH_URL` |
| `NEXTAUTH_SECRET` | Any random string: `openssl rand -base64 32` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in, not set up yet; leave empty |
| `RESEND_API_KEY` | Resend API key (see "Sending email" below for the domain) |
| `RESEND_FROM_EMAIL` | Sends the newsletter, e.g. `brief@youraibrief.com` |
| `RESEND_ACCOUNT_FROM_EMAIL` | Sends sign-in and other account emails, e.g. `hello@youraibrief.com` |
| `RESEND_REPLY_TO` | Where replies go, e.g. `hello@youraibrief.com` |
| `RESEND_FROM_NAME` | The sender name: `YourAIbrief` |
| `ANTHROPIC_API_KEY` | Optional. Claude's "why it matters" lines, merging the same news, and the extra boxes |
| `CRON_SECRET` | Shared secret the hourly QStash schedule sends to `/api/cron/send` |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limits on sign-in codes and the contact form; without them the limits are off, so set both in production |

Then set up the database and start the app:

```bash
npx prisma generate
npx prisma db push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Checks (the same ones CI runs on every pull request):

```bash
npm run type-check
npm run lint
npm test
```

## Deploying

Production runs on Vercel at `https://www.youraibrief.com`, with the database on Supabase.

### 1. Environment variables

Add every variable from the table under "Run it locally" in Vercel for Production (and Preview), then redeploy; Vercel only gives a variable to deployments made after it was saved. Use `https://www.youraibrief.com` for `NEXTAUTH_URL` and `NEXT_PUBLIC_APP_URL` (canonical links and the sitemap use it). Without `ANTHROPIC_API_KEY` the briefs still go out, just without Claude's lines and the extra boxes. Google sign-in is not set up yet; leave its two variables empty.

### 2. Database

Prisma schema changes are not applied on deploy. **Before deploying a change to `prisma/schema.prisma`, update production** from a machine with the production `DATABASE_URL` and `DIRECT_URL`:

```bash
npx prisma db push
```

### 3. Sending email (Resend)

Resend only delivers to other people once the sending domain is verified; until then email reaches only your own Resend account's address.

1. Resend → Domains → Add Domain → `youraibrief.com`, and copy the DNS records it lists (DKIM, SPF and an MX on `send.youraibrief.com`) into the domain's DNS (Squarespace → Domains → `youraibrief.com` → DNS → Custom records). Then press Verify.
2. Add a DMARC record, which Gmail and Yahoo require: type `TXT`, host `_dmarc`, value `v=DMARC1; p=none; rua=mailto:hello@youraibrief.com`.
3. Make `hello@youraibrief.com` reach a real inbox, through forwarding (Squarespace Email or a forwarder such as ImprovMX).
4. Test: sign up with an address that isn't your Resend account's, and check the confirmation arrives from `hello@youraibrief.com` and that replying reaches you.

### 4. Hourly delivery (QStash)

An Upstash QStash schedule calls `/api/cron/send` at the top of every hour with `Authorization: Bearer $CRON_SECRET`. Create it once, and again whenever `CRON_SECRET` changes (it replaces the old one):

```bash
QSTASH_TOKEN=... CRON_SECRET=... ./scripts/setup-qstash-schedule.sh
```

`CRON_SECRET` must match the value in Vercel. The account is in the US region; set `QSTASH_URL` if that changes. Check runs under QStash → Logs. To test by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://www.youraibrief.com/api/cron/send
```

A working run answers `{"ok":true,...}`. Once Claude is set up it also shows `"notes": {"saved": N, "submitted": N}` and `"dailyPages": 2`.

### 5. What each hourly run does

- Sends each confirmed reader their issue when it is their chosen hour (and day, for weekly and monthly) in their timezone. Each send is claimed first, so a retry never sends twice.
- Saves what Claude wrote in the previous run's batch, then sends a new batch to Claude (Message Batches API): a "Why it matters" line and a striking number for each new story, a grouping of headlines that report the same news, and once a day the AI term, tool of the week and quiz. Expect roughly $7–10 a month.
- Saves today's and yesterday's editions at `/brief/YYYY-MM-DD` (the homepage shows the newest one with at least 15 stories), listed in `/sitemap.xml`.

Daily readers get the tool on Mondays (only in a week with a real launch), the term on Wednesdays and the quiz on Fridays; weekly readers get the quiz and monthly readers the term.

### 6. "Your year in AI" (mid-December)

Each eligible reader (joined over a month ago, 5+ briefs this year, not paused) gets one recap a year. Send it by hand:

```bash
# See who would get one, the numbers and the year's top stories. Sends nothing.
curl -H "Authorization: Bearer $CRON_SECRET" "https://www.youraibrief.com/api/admin/send-recap?dryRun=1"

# Send in batches of 50; repeat until "remaining" is 0. Nobody gets two.
curl -H "Authorization: Bearer $CRON_SECRET" "https://www.youraibrief.com/api/admin/send-recap?limit=50"
```
