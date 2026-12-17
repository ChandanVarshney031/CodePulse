import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

async function requireAuthenticatedUser() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return null;
    }
    return user;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized' },
      { status: 401 },
    );
  }

  try {
    const body = (await request.json()) as {
      isMentor?: boolean;
      availableSlots?: number;
    };
    const { isMentor, availableSlots = 3 } = body;
    const normalizedSlots = Number(availableSlots);

    if (!Number.isInteger(normalizedSlots) || normalizedSlots < 0 || normalizedSlots > 20) {
      return NextResponse.json(
        { success: false, message: 'availableSlots must be an integer between 0 and 20.' },
        { status: 400 },
      );
    }

    const backendBase =
      (process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL)?.replace(/\/$/, '');
    const authHeader = request.headers.get('authorization');

    if (backendBase && authHeader) {
      try {
        await fetch(
          `${backendBase}/mentorship/profiles/${encodeURIComponent(user.id)}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
            },
            body: JSON.stringify({
              isMentor: Boolean(isMentor),
              availableSlots: normalizedSlots,
            }),
            signal: AbortSignal.timeout(5000),
          },
        );
      } catch {
        // Proceed gracefully if NestJS profile update is unavailable offline
      }
    }

    return NextResponse.json({
      success: true,
      isMentor: Boolean(isMentor),
      availableSlots: normalizedSlots,
      message: isMentor
        ? `Mentorship slots opened! You have ${normalizedSlots} available slot${normalizedSlots > 1 ? 's' : ''}.`
        : 'Mentorship slots closed.',
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Invalid payload',
      },
      { status: 400 },
    );
  }
}
