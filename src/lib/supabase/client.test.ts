import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createBrowserClient, createServerClient } from '@supabase/ssr';
import { createClient as createBrowserSupabaseClient } from './client';
import { createClient as createServerSupabaseClient } from './server';

vi.mock('@supabase/ssr', () => ({
  createBrowserClient: vi.fn(() => ({ auth: {} })),
  createServerClient: vi.fn(() => ({ auth: {} })),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: vi.fn(() => []),
    set: vi.fn(),
  })),
}));

describe('Supabase client configuration (#7889)', () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const originalPubKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  });

  afterEach(() => {
    if (originalUrl !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    }
    if (originalAnonKey !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    }
    if (originalPubKey !== undefined) {
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPubKey;
    } else {
      delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    }
  });

  it('throws in browser client when NEXT_PUBLIC_SUPABASE_URL is missing', () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
    expect(() => createBrowserSupabaseClient()).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/
    );
    expect(createBrowserClient).not.toHaveBeenCalled();
  });

  it('throws in browser client when NEXT_PUBLIC_SUPABASE_ANON_KEY is missing', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    expect(() => createBrowserSupabaseClient()).toThrow(
      /NEXT_PUBLIC_SUPABASE_ANON_KEY/
    );
    expect(createBrowserClient).not.toHaveBeenCalled();
  });

  it('throws in server client when Supabase env vars are missing', async () => {
    await expect(createServerSupabaseClient()).rejects.toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/
    );
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it('creates browser and server clients when environment variables are provided', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';

    createBrowserSupabaseClient();
    expect(createBrowserClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'test-anon-key'
    );

    await createServerSupabaseClient();
    expect(createServerClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'test-anon-key',
      expect.any(Object)
    );
  });
});
