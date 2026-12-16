import { ChatSentimentService } from './chat-sentiment.service';

describe('ChatSentimentService', () => {
  let chat: ChatSentimentService;

  beforeEach(() => {
    chat = new ChatSentimentService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('allows clean messages and builds structured ChatMessage payloads', () => {
    const res = chat.filterMessage('r1', 'u1', 'Good game!');

    expect(res.allowed).toBe(true);
    expect(res.message).toMatchObject({
      roomId: 'r1',
      userId: 'u1',
      text: 'Good game!',
      flagged: false,
    });
  });

  it('blocks toxic messages case-insensitively with TOXICITY_DETECTED', () => {
    const toxic = chat.filterMessage('r1', 'u1', 'You are using a HACK');

    expect(toxic).toEqual({
      allowed: false,
      reason: 'TOXICITY_DETECTED',
    });
  });

  it('enforces a 5-messages-per-3s burst rate limit and recovers after window expiry', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-08T00:00:00.000Z'));

    for (let i = 0; i < 5; i++) {
      expect(chat.filterMessage('r1', 'u2', `Hello ${i}`).allowed).toBe(true);
    }

    expect(chat.filterMessage('r1', 'u2', 'Burst 6')).toEqual({
      allowed: false,
      reason: 'RATE_LIMIT_EXCEEDED',
    });

    jest.advanceTimersByTime(3100);
    expect(chat.filterMessage('r1', 'u2', 'Recovered').allowed).toBe(true);
  });
});
