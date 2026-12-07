# YourAIbrief

### Your daily AI news, curated for you and delivered on your schedule.

<img width="1512" height="825" alt="YourAIbrief homepage" src="https://github.com/user-attachments/assets/6ef43728-d4b3-431f-87d7-84db99701312" /><img width="1512" height="826" alt="YourAIbrief topic selection" src="https://github.com/user-attachments/assets/be72b4c4-38a3-4ac2-906c-be1e0377ff5f" /><img width="1512" height="766" alt="YourAIbrief dashboard" src="https://github.com/user-attachments/assets/6d600797-73e5-43cb-abbd-6df2cd48bcee" />

**Live now:** [https://your-a-ibrief.vercel.app](https://your-a-ibrief.vercel.app)

## What is YourAIbrief?

AI moves fast, and keeping up usually means checking a dozen websites, feeds, and newsletters, then wading through the noise. YourAIbrief fixes that. You pick the topics you care about and the time you want your brief, and a clean, ad free digest lands in your inbox. No searching, no scrolling, no FOMO.

## What you get

**News that matches your interests**
Choose from 10 topics: AI News, Research Breakthroughs, Startups and Funding, Crypto and Blockchain, Fintech and Business, EdTech and Learning, Autonomous and Robotics, HealthTech and BioAI, Policy and Ethics, and Opinion and Analysis.

**Delivery on your terms**
Pick the exact hour you want your brief, and choose daily, weekly, or monthly delivery. It arrives automatically, right when you want it.

**Trusted sources, less noise**
Stories come from more than 50 reputable outlets like TechCrunch, MIT Technology Review, Nature, and Bloomberg. Sponsored posts, press release fluff, and spam are filtered out before anything reaches you.

**A live preview before you sign up**
Browse a page by page feed of current stories right on the homepage, so you can see exactly what you would be getting.

**Sign in without a password**
Enter your email and click a one time link, or continue with Google. There is nothing to remember and nothing to leak.

**Your own dashboard**
Revisit every past issue, update your topics and delivery time whenever you like, and see how you engage with your briefs.

**A polished experience**
Responsive on every screen, with a light and dark theme and smooth animations throughout.

## How it works

1. You subscribe, choose your topics and delivery time, and confirm your email.
2. A scheduled job checks every hour to see whose delivery time has arrived in their own timezone.
3. For each of those readers, the app gathers fresh articles, filters out the noise, and builds a personalized brief.
4. The brief is saved to your archive and emailed to you.
5. Opens and clicks are tracked per issue, so the dashboard shows real engagement.

## Built with

**Frontend**
Next.js 15, React, TypeScript, Tailwind CSS, Framer Motion

**Backend**
Next.js API routes, Prisma ORM, PostgreSQL (hosted on Supabase)

**Authentication**
NextAuth with Google OAuth and passwordless email links

**Email**
Resend

**News content**
The AI sections of outlets like TechCrunch, The Verge and Ars Technica, AI lab blogs, and well-voted Hacker News stories, read from their public RSS feeds and cached in memory for 15 minutes

**Scheduling and hosting**
Upstash QStash for the hourly delivery check, deployed on Vercel

## Run it locally

You will need Node.js 20 or newer, a PostgreSQL database, and a Resend account.

```bash
git clone https://github.com/Siddhanta22/yourAIbrief.git
cd yourAIbrief
npm install
cp .env.example .env
```

Fill in `.env` with your own values (the template lists everything needed), then set up the database and start the app:

```bash
npx prisma generate
npx prisma db push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and you are in.

Checks (the same ones CI runs on every pull request):

```bash
npm run type-check
npm run lint
npm test
```

## Deploying

Production runs on Vercel at `https://www.youraibrief.com`, with the database on Supabase.

### 1. Environment variables

Add every variable from `.env.example` in Vercel for Production (and Preview), then redeploy; Vercel only gives a variable to deployments made after it was saved. Use `https://www.youraibrief.com` for `NEXTAUTH_URL` and `NEXT_PUBLIC_APP_URL` (canonical links and the sitemap use it). Without `ANTHROPIC_API_KEY` the briefs still go out, just without Claude's lines and the extra boxes.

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
- Saves today's and yesterday's top stories as the public "Today in AI" pages at `/brief/YYYY-MM-DD`, listed in `/sitemap.xml`.

Daily readers get the tool on Mondays (only in a week with a real launch), the term on Wednesdays and the quiz on Fridays; weekly readers get the quiz and monthly readers the term.

### 6. "Your year in AI" (mid-December)

Each eligible reader (joined over a month ago, 5+ briefs this year, not paused) gets one recap a year. Send it by hand:

```bash
# See who would get one, the numbers and the year's top stories. Sends nothing.
curl -H "Authorization: Bearer $CRON_SECRET" "https://www.youraibrief.com/api/admin/send-recap?dryRun=1"

# Send in batches of 50; repeat until "remaining" is 0. Nobody gets two.
curl -H "Authorization: Bearer $CRON_SECRET" "https://www.youraibrief.com/api/admin/send-recap?limit=50"
```
