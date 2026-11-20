import { createClient, SupabaseClient, User, Session } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('placeholder') &&
    !supabaseUrl.includes('your-project')
);

let supabaseInstance: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!supabaseInstance) {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return supabaseInstance;
}

export const supabase = getSupabase();

/**
 * Sign in using GitHub OAuth
 */
export async function signInWithGitHub(nextPath = '/dashboard') {
  const client = getSupabase();
  if (!client) {
    throw new Error('Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}${nextPath}` : undefined;

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'github',
    options: { redirectTo },
  });

  if (error) throw error;
  return data;
}

/**
 * Sign in using Google OAuth
 */
export async function signInWithGoogle(nextPath = '/dashboard') {
  const client = getSupabase();
  if (!client) {
    throw new Error('Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}${nextPath}` : undefined;

  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error) throw error;
  return data;
}

/**
 * Sign in using standard Email & Password
 */
export async function signInWithEmail(email: string, password: string): Promise<{ user: User | null; session: Session | null }> {
  const client = getSupabase();
  if (!client) {
    throw new Error('Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;
  return data;
}

/**
 * Sign up using Email & Password
 */
export async function signUpWithEmail(email: string, password: string, fullName?: string) {
  const client = getSupabase();
  if (!client) {
    throw new Error('Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName || 'Aether User',
      },
    },
  });

  if (error) throw error;
  return data;
}

const signOutListeners = new Set<() => void>();

/** Registers a client-side cache reset callback executed whenever signOut() runs. */
export function onClientSignOut(listener: () => void): () => void {
  signOutListeners.add(listener);
  return () => {
    signOutListeners.delete(listener);
  };
}

function clearClientAuthArtifacts() {
  if (typeof document !== 'undefined') {
    // Clear both scoped (/admin) and legacy (/) admin cookies.
    document.cookie = 'aether_admin_token=; path=/admin; max-age=0; SameSite=Lax';
    document.cookie = 'aether_admin_token=; path=/; max-age=0; SameSite=Lax';
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem('aether_user');
    } catch {
      // Ignore storage errors
    }
  }
  for (const listener of signOutListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

/**
 * Sign in with Magic Link (passwordless email)
 */
export async function signInWithMagicLink(email: string) {
  const client = getSupabase();
  if (!client) {
    throw new Error('Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/login?next=/dashboard` : undefined;

  const { data, error } = await client.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: redirectTo,
    },
  });

  if (error) throw error;
  return data;
}

/**
 * Sign out current user
 */
export async function signOut() {
  clearClientAuthArtifacts();
  const client = getSupabase();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

/**
 * Get current session
 */
export async function getSession(): Promise<Session | null> {
  const client = getSupabase();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session;
}
