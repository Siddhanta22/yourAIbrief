// Shapes of the stories and sections stored with each issue (Newsletter.sections).

export interface NewsletterSection {
  id: string;
  title: string;
  description?: string;
  articles: NewsletterArticle[];
  category: string;
  order: number;
}

export interface NewsletterArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: Date;
  tags: string[];
  relevance: number;
  image?: string;
  whyItMatters?: string | null; // written by Claude ahead of the send
  alsoCoveredBy?: { source: string; url: string }[]; // other outlets with the same news
  figure?: { value: string; label: string } | null; // a striking number from the story (number box)
  firstSeenAt?: Date | string; // when the library first stored it: an issue's window is counted by this
  score?: number | null; // Claude's 1-5 quality score; null until it has read the story
  section?: string; // where the new email files it (see taxonomy)
  topic?: string; // see taxonomy; Try This has none when it isn't from a story
  opinion?: boolean; // an opinion piece: shown with the 💬 tag
  builderWhy?: string | null; // "Why it matters" for builders
  otherSide?: string | null; // the fair counterpoint to an opinion piece
}
