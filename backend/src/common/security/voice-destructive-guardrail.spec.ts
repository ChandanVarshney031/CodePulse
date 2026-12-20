import { VoiceDestructiveGuardrail } from './voice-destructive-guardrail';

describe('VoiceDestructiveGuardrail', () => {
  const guardrail = new VoiceDestructiveGuardrail();

  it('blocks catastrophic commands, requires confirmation for risky ones, and allows safe ones', () => {
    expect(guardrail.evaluate('rm -rf /').action).toBe('block');
    expect(guardrail.evaluate('git push origin main --force').action).toBe(
      'require_confirmation',
    );
    expect(guardrail.evaluate('npm test').action).toBe('allow');
  });
});
