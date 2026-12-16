import { WebrtcVoiceService } from './webrtc-voice.service';

describe('WebrtcVoiceService', () => {
  let voice: WebrtcVoiceService;

  beforeEach(() => {
    voice = new WebrtcVoiceService();
  });

  it('negotiates Opus WebRTC sessions and adapts bitrate to packet loss', () => {
    const session = voice.negotiatePeer(
      'peer-99',
      'battle-42',
      'v=0\no=- 123 IN IP4 0.0.0.0',
    );
    expect(session).toMatchObject({
      peerId: 'peer-99',
      roomId: 'battle-42',
      codec: 'opus',
      bitrateKbps: 32,
    });

    expect(voice.adaptBitrate('peer-99', 15)).toBe(16);
    expect(voice.adaptBitrate('peer-99', 5)).toBe(16);
    expect(voice.adaptBitrate('peer-99', 1)).toBe(48);
  });

  it('returns default 32kbps when adapting unknown peers', () => {
    expect(voice.adaptBitrate('missing-peer', 25)).toBe(32);
  });

  it('terminates active sessions cleanly', () => {
    voice.negotiatePeer('peer-1', 'battle-1', 'v=0');
    expect(voice.terminateSession('peer-1')).toBe(true);
    expect(voice.terminateSession('peer-1')).toBe(false);
  });
});
