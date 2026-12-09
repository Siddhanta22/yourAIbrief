import type { ReaderView } from '@/core/readerStore';

// Shared by the Your brief page's pieces.

export type Reader = ReaderView;

export const ui = {
  section: 'mt-10 border-t-[3px] border-ink pt-4',
  label: 'text-[15px] font-semibold text-accent',
  lede: 'font-serif text-lg leading-normal text-ink-2 mt-1',
  detail: 'block text-sm leading-[1.45] text-muted mt-1',
  choice: (on: boolean) =>
    `flex flex-col justify-start text-left p-4 border-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
      on ? 'border-ink bg-paper-2' : 'border-rule hover:border-ink'
    }`,
  fieldLabel: 'block text-[15px] font-semibold text-ink',
  link: 'link-ink text-[15px] font-semibold',
};

// Every POST answers { success, message? } at least; a 401 asks for sign-in.
export async function post<T = Record<string, unknown>>(url: string, body: unknown): Promise<T & { success: boolean; message?: string; signIn?: boolean }> {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) return { ...data, success: false, message: data.message || 'That didn’t go through. Try again in a minute.' };
    return data;
  } catch {
    return { success: false, message: 'We couldn’t reach the server. Check your connection and try again.' } as T & { success: false; message: string };
  }
}
