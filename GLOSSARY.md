# Glossary

The words we use for YourAIbrief, in code, docs, pull requests and on the site. Keep this file
current: a new or renamed term updates it in the same pull request. How things look is in
[DESIGN.md](DESIGN.md).

## The product

- **Brief**: what a reader receives. Used for the emailed newsletter as a whole.
- **Issue**: one reader's personal brief for one send, built from their topics, level and
  length. Opened in a browser at `/issue/<id>` (signed link) and listed under Your past briefs.
- **Edition**: the public brief for one day, the same for everyone: up to 30 stories ranked by
  coverage, refreshed hourly during the day and then frozen at `/brief/<day>`. The homepage
  shows the newest edition with at least 15 stories. Not to be confused with an issue.
- **Past editions**: the list of every saved edition, at `/brief/past`.
- **More from this day**: the folded list at the end of an edition holding the day's stories the
  chosen length leaves out.
- **Subscription slip**: the sign-up box inside the edition: one email field, then the rest of
  the sign-up in place.
- **Day edition / night edition**: the site's light and dark looks. The moon in the header
  switches between them.
- **Nameplate**: the "YourAIbrief" title at the top of every page.

## A reader's account

- **Your brief**: the one page where a reader sees and changes everything about their brief, at
  `/preferences`. Replaces the old dashboard and preferences pages. Needs the device signed in.
- **Manage preferences**: the link at the bottom of every email; it opens Your brief.
- **One-tap action**: a button in an email that makes one small change without signing in: stay,
  weekly, pause 2 weeks or a month, Skim, Dive, builder, more or fewer of a topic. Everything else
  on Your brief needs the reader signed in, so a forwarded email shows nobody their settings.
- **Offer**: an email link that brings a reader to Your brief with one one-tap action waiting in a
  box at the top. The link alone changes nothing; the reader taps to confirm.
- **Paused / switched off**: paused stops the brief until a date and it restarts on its own;
  switched off (unsubscribed) stops it until the reader starts it again.
- **Changing email**: a code to the current address, then one to the new address; the old address
  gets a notice, and links in old emails stop working. An address another reader has is refused.
- **Deleting an account**: from Your brief, confirmed with an emailed code; erases the account and
  the record of every brief sent to it.

## Reader choices

- **Builder**: someone making things with AI now: AI engineers, software engineers, founders,
  students and hobbyists with their own projects. They follow models and APIs, inference and
  infrastructure, tools and agents, research, startups and what companies are building, the rules
  that touch shipping, and product security; less so consumer features, culture, jobs commentary
  and general politics.
- **Builder lean**: how builders' stories are ranked, on the edition and in their brief: each
  story nudged up or down by its section and topic to suit builders. A nudge, not a filter. Inside
  the sections it is smaller than one More or Less, so a topic a builder set by hand wins; The Big
  One leans for every builder alike, as topic settings never touch it.
- **Level**: who a brief is written for. At sign-up readers pick *I build with it* (`builder`)
  or *I'm just keeping up* (`curious`); the edition's switch calls them Builders and Keeping up.
- **Length**: *Skim* (`quick`), *Read* (`standard`) or *Dive* (`deep`): how many full stories
  and one-liners a brief holds. Length changes how many stories, not how they are written.
- **Topics**: what a reader follows, each set to More, Normal or Less.
- **Frequency** and **delivery time**: daily, weekly or monthly, at the hour the reader picks.

## Inside a brief

- **Section**: a part of a brief. The Big One, Fresh Drops, Follow the Money, Rulebook,
  Lab Notes, Under the Hood (builders only), Lightning Round, Try This.
- **The Big One**: the lead story.
- **Lightning Round**: one-liners.
- **Why it matters**: the note under a story. Builders get the builder version.
- **The other side**: an opposing view on an opinion piece, written by AI and labelled
  "written by AI" (no model named). The only part of a brief labelled as AI-written.
- **Also covered by**: the other outlets that reported the same story.
- **Coverage**: how many outlets reported a story; stories with more coverage rank higher.
- **Extras**: the term, tool and quiz shared by everyone on a given day.
- **Share card**: the picture a chat or social app shows under a link to the site. A day's edition has its own (its date and The Big One); every other page shows the site card.
- **Quiz**: three questions about the week's stories, answered at `/quiz`.
