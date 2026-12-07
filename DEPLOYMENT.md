# 🚀 AI Newsletter Platform - Deployment Guide

## Quick Deploy Options

### Option 1: Vercel (Recommended - 5 minutes)

1. **Install Vercel CLI** (if not already installed):
   ```bash
   npm install -g vercel
   ```

2. **Deploy to Vercel**:
   ```bash
   npx vercel
   ```

3. **Follow the prompts**:
   - Link to existing project or create new
   - Set project name (e.g., `ai-newsletter-platform`)
   - Choose your team/account

4. **Set Environment Variables** in Vercel Dashboard:
   - Go to your project settings
   - Add all variables from your `.env` file

### Option 2: Railway (Alternative)

1. **Connect your GitHub repo** to Railway
2. **Set environment variables** in Railway dashboard
3. **Deploy automatically** on git push

## Required Environment Variables

```bash
# Database
DATABASE_URL="your-production-database-url"

# Authentication
NEXTAUTH_URL="https://your-domain.vercel.app"
NEXTAUTH_SECRET="your-production-secret-key"

# Email (Resend). The domain must be verified in Resend; see "Sending email" below.
RESEND_API_KEY="your-resend-api-key"
RESEND_FROM_EMAIL="brief@youraibrief.com"          # sends the newsletter
RESEND_ACCOUNT_FROM_EMAIL="hello@youraibrief.com"  # sends sign-in, confirmation and other account emails
RESEND_REPLY_TO="hello@youraibrief.com"            # where readers' replies go; must reach a real inbox
RESEND_FROM_NAME="YourAIbrief"

# Claude writes the "Why it matters" lines and spots the same news from several
# outlets (hourly, Message Batches API). Without a key, briefs go out without them.
ANTHROPIC_API_KEY="your-anthropic-api-key"

# Cron Job
CRON_SECRET="your-cron-secret"

# Development
NODE_ENV="production"
NEXT_PUBLIC_APP_URL="https://your-domain.vercel.app"
```

## Database Setup

### Option 1: Vercel Postgres
1. Create a Postgres database in Vercel
2. Copy the connection string to `DATABASE_URL`
3. Run migrations: `npx prisma db push`

### Option 2: Supabase (Free tier available)
1. Create a Supabase project
2. Get the connection string
3. Run migrations: `npx prisma db push`

## Domain Setup

1. **Custom Domain** (Optional):
   - Add your domain in Vercel dashboard
   - Update DNS records
   - Update `NEXTAUTH_URL` and `NEXT_PUBLIC_APP_URL`

2. **Default Domain**:
   - Vercel provides: `your-project.vercel.app`

## Sending email

Resend only delivers to other people once the sending domain is verified. Until then
(including when `RESEND_FROM_EMAIL` is unset and the code falls back to
`onboarding@resend.dev`) email reaches only the address on your own Resend account.

1. **Verify the domain in Resend.** Resend → Domains → Add Domain → `youraibrief.com`.
   Resend lists a few DNS records (DKIM, SPF and an MX on `send.youraibrief.com`).
2. **Add those records where the domain's DNS lives** (Squarespace → Domains →
   `youraibrief.com` → DNS → Custom records), copying each name, type and value exactly.
   Then press Verify in Resend; it can take from minutes to a few hours.
3. **Add a DMARC record**, which Gmail and Yahoo require from bulk senders:
   type `TXT`, host `_dmarc`, value `v=DMARC1; p=none; rua=mailto:hello@youraibrief.com`.
4. **Make `hello@youraibrief.com` reach a real inbox.** Set up forwarding to your own
   address (Squarespace → Domains → `youraibrief.com` → Email, if offered, or a free
   forwarder such as ImprovMX, which adds its own MX records).
5. **Set the `RESEND_*` variables above in Vercel** for Production and Preview, then redeploy.
6. **Test:** sign up with an address that is not your Resend account's, and check the
   confirmation arrives, comes from `hello@youraibrief.com`, and that replying reaches you.

## Cron Job Setup

1. **Set up automated newsletter delivery**:
   - Use a service like cron-job.org
   - Set up daily cron job to hit: `https://your-domain.vercel.app/api/cron/send?key=your-cron-secret`

2. **Recommended schedule**:
   - Every 30 minutes to check for users due for newsletters

## Sending "Your year in AI" (mid-December)

Each eligible reader (joined over a month ago, 5+ briefs this year, not paused)
gets one recap a year. Run it by hand from a terminal:

```bash
# 1. See who would get one, the numbers, and the year's top stories. Sends nothing.
curl -H "Authorization: Bearer $CRON_SECRET" "https://youraibrief.com/api/admin/send-recap?dryRun=1"

# 2. Send in batches of 50; repeat until "remaining" is 0. Nobody gets two.
curl -H "Authorization: Bearer $CRON_SECRET" "https://youraibrief.com/api/admin/send-recap?limit=50"
```

## "Why it matters" lines (Claude)

Every hourly run, after the briefs go out, the app:

1. Saves what Claude wrote in the previous run's batch (batches usually finish within the hour).
2. Sends one new batch to Claude Sonnet 5.5: a "Why it matters" line for each story
   from the last week that doesn't have one yet (at most 300 per run), plus one
   request that groups the last two days' headlines reporting the same news.

A story newer than the last batch goes out with its source's own summary.
Merged stories show "Also covered by" links, and the most-covered story among
a reader's topics becomes their top story. Expect roughly $7–10 a month.

The notes live in the `StoryNote` table. **Before deploying this change, add
the table to the production database** from a machine with the production
`DATABASE_URL`/`DIRECT_URL` (it only adds a table; nothing existing changes):

```bash
npx prisma db push
```

Then add `ANTHROPIC_API_KEY` in Vercel (Production and Preview) and redeploy.
The cron response shows `"notes": {"saved": N, "submitted": N}` once it is working.

### Extra boxes (number, term, tool, quiz)

The same batch also picks out a striking number from each story (the 🔢 box,
shown only if the number appears in the story as sent), and once a day asks
for the 📖 AI term, 🛠️ tool of the week and 🧠 quiz, written from the week's
most-covered stories (about half a cent a day). They live in new `StoryNote`
columns (`figure`, `figureLabel`) and a new `BriefExtras` table. **Before
deploying this change, run `npx prisma db push` against production again**:
it only adds two nullable columns and a table. Quiz answers are stored as
`quiz_answer` rows in `UserAnalytics`.

Daily readers get the tool on Mondays (only in a week with a real launch),
the term on Wednesdays and the quiz on Fridays; weekly readers get the quiz,
monthly readers the term. The number appears in every issue that has one.

## "Today in AI" pages and "View in browser"

Each hourly run saves today's and yesterday's top stories (UTC days) to the
new `DailyBrief` table; they're public at `/brief/YYYY-MM-DD`, `/brief` opens
the newest day, and `/sitemap.xml` lists them for search engines. Each
issue's email is also kept with the issue (new `Newsletter.html` column), so
the "View in browser" link at the top of the email (`/issue/<id>?sig=…`,
private and never indexed) shows it as sent; older issues are rebuilt from
their stories, without per-issue touches like the issue number or boxes.

**Before deploying this change, run `npx prisma db push` against production**
(it only adds the `DailyBrief` table and the nullable `Newsletter.html`
column). Set `NEXT_PUBLIC_APP_URL` to the public address (for example
`https://youraibrief.com`) so canonical links and the sitemap use it; without
it they fall back to `NEXTAUTH_URL`. The
cron response shows `"dailyPages": 2` once it is working.

## Post-Deployment Checklist

- [ ] Environment variables set correctly
- [ ] Database migrations run
- [ ] Test email delivery
- [ ] Test user signup flow
- [ ] Test newsletter delivery
- [ ] Custom domain configured (if desired)
- [ ] Cron job set up for automated delivery

## Monitoring

- **Vercel Analytics**: Built-in performance monitoring
- **Resend Dashboard**: Email delivery, bounces and complaints
- **Database Monitoring**: Check your database provider's dashboard

## Support

If you encounter issues:
1. Check Vercel deployment logs
2. Verify environment variables
3. Test API endpoints individually
4. Check database connectivity 