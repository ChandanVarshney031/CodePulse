import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

interface StoredMentorshipRequest {
  id: string;
  menteeId: string;
  mentorUsername: string;
  mentorId?: string;
  projectGoals: string;
  expectedHours: number;
  message: string;
  menteeUsername: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

const MAX_STORED_REQUESTS = 500;
const requestsStore: StoredMentorshipRequest[] = [];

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
      mentorId?: string;
      mentorUsername?: string;
      projectGoals?: string;
      expectedHours?: number;
      message?: string;
    };
    const { mentorId, mentorUsername, projectGoals, expectedHours, message } = body;

    if (typeof projectGoals !== 'string' || !projectGoals.trim()) {
      return NextResponse.json(
        { success: false, message: 'Project goals are required.' },
        { status: 400 },
      );
    }

    const parsedHours = Number(expectedHours);
    if (!Number.isFinite(parsedHours) || parsedHours <= 0 || parsedHours > 168) {
      return NextResponse.json(
        { success: false, message: 'Expected hours must be between 1 and 168.' },
        { status: 400 },
      );
    }

    if (typeof message !== 'string' || !message.trim()) {
      return NextResponse.json(
        { success: false, message: 'Message to the mentor is required.' },
        { status: 400 },
      );
    }

    const backendBase =
      (process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL)?.replace(/\/$/, '');
    const authHeader = request.headers.get('authorization');

    if (backendBase && mentorId && authHeader) {
      try {
        const backendRes = await fetch(
          `${backendBase}/mentorship/sessions?apprenticeId=${encodeURIComponent(user.id)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
            },
            body: JSON.stringify({
              mentorId,
              focusTopic: projectGoals.trim(),
              notes: message.trim(),
              expectedHours: parsedHours,
            }),
            signal: AbortSignal.timeout(5000),
          },
        );
        if (backendRes.ok) {
          const payload = await backendRes.json();
          return NextResponse.json(
            {
              success: true,
              message: 'Mentorship request submitted successfully!',
              data: payload?.data ?? payload,
            },
            { status: 201 },
          );
        }
      } catch {
        // Fall back to authenticated local store when NestJS mentorship endpoint is unreachable
      }
    }

    const menteeUsername =
      (typeof user.user_metadata?.user_name === 'string' && user.user_metadata.user_name) ||
      user.email?.split('@')[0] ||
      user.id;

    const newRequest: StoredMentorshipRequest = {
      id: `req-${randomUUID()}`,
      menteeId: user.id,
      mentorId: mentorId || '',
      mentorUsername: mentorUsername || 'mentor',
      projectGoals: projectGoals.trim(),
      expectedHours: parsedHours,
      message: message.trim(),
      menteeUsername,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    if (requestsStore.length >= MAX_STORED_REQUESTS) {
      requestsStore.shift();
    }
    requestsStore.push(newRequest);

    return NextResponse.json(
      {
        success: true,
        message: 'Mentorship request submitted successfully!',
        data: newRequest,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Invalid request payload',
      },
      { status: 400 },
    );
  }
}

export async function GET() {
  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized' },
      { status: 401 },
    );
  }

  return NextResponse.json({
    success: true,
    data: requestsStore.filter((entry) => entry.menteeId === user.id),
  });
}
