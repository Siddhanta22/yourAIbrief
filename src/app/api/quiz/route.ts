import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/core/prisma';
import { buildClickUrl, readQuiz, type QuizLink } from '@/core/signedLinks';
import { extrasById } from '@/core/storyNoteStore';
import { QUIZ_ANSWER, quizResult } from '@/core/extras';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The quiz page reads its state here (GET) and sends answers here (POST). The
// email's answer links only open the page, and the page asks the reader to
// confirm before sending, so mail scanners (even ones that run scripts) don't
// answer. A reader's first answer to each question is the one that counts.

const answerSchema = z
  .object({
    n: z.string().max(100),
    x: z.string().max(100),
    sig: z.string().max(200),
    q: z.number().int().min(0).max(2),
    a: z.number().int().min(0).max(2),
  })
  .strict();

interface StoredAnswer {
  question?: unknown;
  choice?: unknown;
}

async function quizState(link: QuizLink, origin: string, answer?: { question: number; choice: number }) {
  const [issue, extras] = await Promise.all([
    prisma.newsletter.findUnique({ where: { id: link.newsletterId }, select: { subscriptions: { select: { userId: true }, take: 1 } } }),
    extrasById(link.extrasId),
  ]);
  const userId = issue?.subscriptions[0]?.userId;
  const quiz = extras?.quiz;
  if (!userId || !quiz) return null;

  if (answer && answer.question < quiz.length) {
    // First answer wins, also when two taps arrive together: the check and the
    // insert run under a lock for this reader and quiz.
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`quiz:${userId}:${link.extrasId}`}))`;
      const existing = await tx.userAnalytics.findFirst({
        where: {
          userId,
          eventType: QUIZ_ANSWER,
          AND: [{ eventData: { path: ['extrasId'], equals: link.extrasId } }, { eventData: { path: ['question'], equals: answer.question } }],
        },
        select: { id: true },
      });
      if (existing) return;
      await tx.userAnalytics.create({
        data: {
          userId,
          eventType: QUIZ_ANSWER,
          eventData: {
            extrasId: link.extrasId,
            newsletterId: link.newsletterId,
            question: answer.question,
            choice: answer.choice,
            correct: quiz[answer.question].answer === answer.choice,
          },
        },
      });
    });
  }

  const events = await prisma.userAnalytics.findMany({
    where: { eventType: QUIZ_ANSWER, eventData: { path: ['extrasId'], equals: link.extrasId } },
    select: { userId: true, eventData: true },
    orderBy: { timestamp: 'asc' },
  });
  const byUser = new Map<string, Map<number, number>>();
  for (const e of events) {
    const d = (e.eventData ?? {}) as StoredAnswer;
    if (typeof d.question !== 'number' || typeof d.choice !== 'number') continue;
    const answers = byUser.get(e.userId) ?? new Map<number, number>();
    if (!answers.has(d.question)) answers.set(d.question, d.choice);
    byUser.set(e.userId, answers);
  }
  const mine = byUser.get(userId) ?? new Map<number, number>();

  const otherScores = [...byUser]
    .filter(([id, answers]) => id !== userId && quiz.every((_, i) => answers.has(i)))
    .map(([, answers]) => quiz.filter((q, i) => answers.get(i) === q.answer).length);

  return {
    questions: quiz.map((q, i) => {
      const choice = mine.get(i);
      return {
        question: q.question,
        choices: q.choices,
        answered:
          choice === undefined
            ? null
            : { choice, answer: q.answer, correct: choice === q.answer, explanation: q.explanation, readUrl: buildClickUrl(origin, link.newsletterId, q.url) },
      };
    }),
    result: quizResult(quiz, mine, otherScores),
  };
}

const notFound = () => NextResponse.json({ success: false, message: 'We could not find that quiz any more.' }, { status: 404 });
const invalid = () => NextResponse.json({ success: false, message: 'This link doesn’t work any more. Try the one in your latest brief.' }, { status: 403 });

export async function GET(request: NextRequest) {
  const link = readQuiz(request.nextUrl.searchParams);
  if (!link) return invalid();
  const state = await quizState(link, request.nextUrl.origin);
  return state ? NextResponse.json({ success: true, ...state }) : notFound();
}

export async function POST(request: NextRequest) {
  const parsed = answerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, message: 'That didn’t go through. Try again in a minute.' }, { status: 400 });
  const { n, x, sig, q, a } = parsed.data;
  const link = readQuiz(new URLSearchParams({ n, x, sig }));
  if (!link) return invalid();
  const state = await quizState(link, request.nextUrl.origin, { question: q, choice: a });
  return state ? NextResponse.json({ success: true, ...state }) : notFound();
}
