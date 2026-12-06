/** Entry of `luna-auth.js`: starts the sign-in runtime when the page is ready. */
import { boot } from './auth';

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => boot(window));
  else boot(window);
}
