import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import * as store from './store.js';
import { createSync } from './sync.js';
// The web address is shared with other projects on the same account, so keys carry the app's name.
const kv = {
  getItem: k => localStorage.getItem(`stack.${k}`),
  setItem: (k, v) => localStorage.setItem(`stack.${k}`, v),
  removeItem: k => localStorage.removeItem(`stack.${k}`),
};
export const sync = createSync({ url: SUPABASE_URL, key: SUPABASE_KEY, store, kv });
