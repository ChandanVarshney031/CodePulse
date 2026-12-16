import { StreamChunk } from '../../../src/types/backend';
import { StreamRunnerService } from './stream-runner.service';

describe('StreamRunnerService', () => {
  let runner: StreamRunnerService;

  beforeEach(() => {
    runner = new StreamRunnerService();
  });

  it('buffers stdout/stderr chunks and delivers them to real-time subscribers', () => {
    const execId = 'exec-123';
    const received: StreamChunk[] = [];

    const unsubscribe = runner.subscribeStream(execId, (chunk) => {
      received.push(chunk);
    });
    expect(runner.pushStdout(execId, 'Compiling program...\n')).toBe(true);
    expect(runner.pushStderr(execId, 'Warning: unused variable\n')).toBe(true);

    expect(received).toHaveLength(2);
    expect(received[0]).toMatchObject({
      stream: 'stdout',
      data: 'Compiling program...\n',
    });
    expect(received[1]).toMatchObject({
      stream: 'stderr',
      data: 'Warning: unused variable\n',
    });

    unsubscribe();
    runner.pushStdout(execId, 'After unsubscribe\n');
    expect(received).toHaveLength(2);
  });

  it('flushes buffered chunks to WebSocket and drains the buffer', () => {
    const execId = 'exec-456';
    runner.createStreamBuffer(execId, 8192);
    runner.pushStdout(execId, 'line 1\n');
    runner.pushStderr(execId, 'err 1\n');

    const flushed = runner.flushToWebSocket(execId);
    expect(flushed).toHaveLength(2);
    expect(runner.flushToWebSocket(execId)).toEqual([]);
  });

  it('returns an empty array when flushing an unknown execution ID', () => {
    expect(runner.flushToWebSocket('unknown-exec')).toEqual([]);
  });
});
