// Team mode is on when both of these are set before the app is built.
// Neither is a secret: the rules inside the database decide who can see what.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export interface TeamSettings {
  url: string;
  key: string;
}
export const TEAM: TeamSettings | null = url && key ? { url, key } : null;
