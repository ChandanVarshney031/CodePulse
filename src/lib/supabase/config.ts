export interface SupabaseConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

/**
 * Reads Supabase configuration exclusively from public environment variables
 * without throwing, allowing middleware to bypass session refresh when unset.
 */
export function getOptionalSupabaseConfig(): Partial<SupabaseConfig> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  return {
    supabaseUrl: supabaseUrl || undefined,
    supabaseAnonKey: supabaseAnonKey || undefined,
  };
}

/**
 * Returns required Supabase URL and anon key from environment variables,
 * throwing an explicit configuration error if either is missing.
 */
export function getSupabaseConfig(): SupabaseConfig {
  const { supabaseUrl, supabaseAnonKey } = getOptionalSupabaseConfig();

  if (!supabaseUrl) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL environment variable. Configure it in .env.local.'
    );
  }

  if (!supabaseAnonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable. Configure it in .env.local.'
    );
  }

  return { supabaseUrl, supabaseAnonKey };
}
