import { createStore } from './store';

/** Daily goal in minutes (also the length of "Today's practice") and the last day a session was finished. */
export const todayPrefs = createStore('pt.today', { minutes: 20, lastDone: '' });
