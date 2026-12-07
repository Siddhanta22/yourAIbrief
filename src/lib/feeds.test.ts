import { describe, expect, it } from 'vitest';
import { parseFeed } from './feeds';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Example AI</title>
    <item>
      <title>Lab ships a smaller model &amp; open weights</title>
      <link>https://example.com/small-model</link>
      <pubDate>Fri, 04 Dec 2026 15:30:00 +0000</pubDate>
      <description><![CDATA[<p>The model runs <b>on a laptop</b>.</p>]]></description>
      <media:content url="https://example.com/small-model.jpg" medium="image" />
    </item>
    <item>
      <title>A post with no picture</title>
      <link>https://example.com/no-picture</link>
      <pubDate>Thu, 03 Dec 2026 09:00:00 +0000</pubDate>
      <description>Plain text summary.</description>
    </item>
  </channel>
</rss>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Example Atom</title>
  <entry>
    <title>Agents get a memory upgrade</title>
    <link rel="alternate" href="https://example.org/agents-memory" />
    <id>tag:example.org,2026:1</id>
    <published>2026-12-05T08:00:00Z</published>
    <updated>2026-12-05T09:00:00Z</updated>
    <summary type="html">&lt;p&gt;Agents now remember &lt;em&gt;across sessions&lt;/em&gt;.&lt;/p&gt;&lt;img src="https://example.org/memory.png"&gt;</summary>
  </entry>
</feed>`;

describe('parseFeed', () => {
  it('reads RSS items with their image, plain-text summary and date', async () => {
    const items = await parseFeed(RSS);

    expect(items).toEqual([
      {
        title: 'Lab ships a smaller model & open weights',
        url: 'https://example.com/small-model',
        summary: 'The model runs on a laptop.',
        publishedAt: new Date('2026-12-04T15:30:00Z'),
        image: 'https://example.com/small-model.jpg',
      },
      {
        title: 'A post with no picture',
        url: 'https://example.com/no-picture',
        summary: 'Plain text summary.',
        publishedAt: new Date('2026-12-03T09:00:00Z'),
        image: undefined,
      },
    ]);
  });

  it('reads Atom entries, taking the image from the summary HTML', async () => {
    const items = await parseFeed(ATOM);

    expect(items).toEqual([
      {
        title: 'Agents get a memory upgrade',
        url: 'https://example.org/agents-memory',
        summary: 'Agents now remember across sessions.',
        publishedAt: new Date('2026-12-05T08:00:00Z'),
        image: 'https://example.org/memory.png',
      },
    ]);
  });
});
