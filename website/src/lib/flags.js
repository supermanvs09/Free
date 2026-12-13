/* Feature switches, read from the environment at build time (Vite).
   VITE_PROMPTBREAK=off hides the Promptbreak challenge everywhere: its pages
   (they redirect home), the popup, the menu, footer and search entries, and
   the sitemap. Anything else, or unset, keeps it on. See .env.example. */
export const PROMPTBREAK = String(import.meta.env.VITE_PROMPTBREAK ?? 'on').toLowerCase() !== 'off';
