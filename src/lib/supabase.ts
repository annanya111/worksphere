import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const isPlaceholder = (value?: string): boolean => {
  if (!value) return true;
  const trimmed = value.trim();
  return (
    trimmed.length === 0 ||
    trimmed.includes("your-project-ref") ||
    trimmed.includes("your-supabase-anon-key")
  );
};

export const isSupabaseConfigured =
  !isPlaceholder(supabaseUrl) && !isPlaceholder(supabaseAnonKey);

const resolvedUrl = isSupabaseConfigured
  ? (supabaseUrl as string).trim()
  : "https://placeholder-unconfigured.supabase.co";

const resolvedKey = isSupabaseConfigured
  ? (supabaseAnonKey as string).trim()
  : "placeholder-anon-key";

export const supabase: SupabaseClient = createClient(resolvedUrl, resolvedKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
