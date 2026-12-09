import type { PreferenceChange } from './readerPrefs';
import type { TopicSetting } from './feedback';
import { isStoryTopicId, topicLabel } from './taxonomy';

// The buttons in our emails ("Yes, keep it coming", "Switch to weekly", "Pause
// 2 weeks"…) work with one tap and no sign-in. Each does one small, harmless
// thing, so a forwarded email can do no more than that: everything else on the
// Your brief page needs the reader signed in.

export const ONE_TAP_ACTIONS = ['quick', 'deep', 'builder', 'add', 'less', 'stay', 'weekly', 'pause14', 'pause30'] as const;
export type OneTapAction = (typeof ONE_TAP_ACTIONS)[number];

export interface OneTap {
  change?: PreferenceChange;
  topicSettings?: Record<string, TopicSetting>;
  done: string; // what the reader is told afterwards
}

export function oneTap(action: string, topic: string | null, reader: { pausedUntil: string | null; dayOfWeek: string }): OneTap | null {
  const paused = !!reader.pausedUntil;
  switch (action) {
    case 'quick':
      return { change: { length: 'quick' }, done: 'Done. Your briefs are now Skim.' };
    case 'deep':
      return { change: { length: 'deep' }, done: 'Done. Your briefs are now Dive.' };
    case 'builder':
      return { change: { level: 'builder' }, done: 'Done. You’re on the builder version.' };
    case 'add':
    case 'less':
      if (!topic || !isStoryTopicId(topic)) return null;
      return action === 'add'
        ? { topicSettings: { [topic]: 'more' }, done: `Done. You’ll see more ${topicLabel(topic)} stories.` }
        : { topicSettings: { [topic]: 'less' }, done: `Done. You’ll see fewer ${topicLabel(topic)} stories.` };
    case 'stay':
      return { change: paused ? { resume: true } : {}, done: 'Great, glad you’re staying. Your brief keeps coming.' };
    case 'weekly':
      return { change: { frequency: 'weekly', ...(paused ? { resume: true as const } : {}) }, done: `Done. You’ll get one brief every ${reader.dayOfWeek}.` };
    case 'pause14':
      return { change: { pauseDays: 14 }, done: 'Paused for 2 weeks. It starts again on its own.' };
    case 'pause30':
      return { change: { pauseDays: 30 }, done: 'Paused for a month. It starts again on its own.' };
    default:
      return null;
  }
}
