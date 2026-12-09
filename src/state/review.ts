import { useSyncExternalStore } from 'react';
import { createStore } from './store';
import type { ReviewCard } from '../practice/review';

/** Difficult passages scheduled for review (per profile). */
export const reviewStore = createStore('pt.review', { cards: {} as Record<string, ReviewCard> });

const KEY = 'pt.reviewActive';

/** The passage being reviewed in this tab (set when opened from the review list). */
export function activeReview(): string | null {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}

let nonce = 0;
const listeners = new Set<() => void>();

export function setActiveReview(id: string | null) {
  try { if (id) sessionStorage.setItem(KEY, id); else sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  if (id) { nonce++; listeners.forEach((l) => l()); }
}

/** Changes each time a review starts (so the same song can be reopened on another passage). */
export function useReviewNonce(): number {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => nonce);
}
