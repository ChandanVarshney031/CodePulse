import { PtraceJailService } from './ptrace-jail.service';

describe('PtraceJailService', () => {
  let jail: PtraceJailService;

  beforeEach(() => {
    jail = new PtraceJailService();
  });

  it('permits default-safe syscalls and blocks dangerous syscalls with audit log', () => {
    const safeCheck = jail.interceptSyscall(1234, 'read');
    expect(safeCheck).toEqual({ allowed: true, action: 'ALLOW' });

    const blockedSocket = jail.interceptSyscall(1234, 'socket');
    expect(blockedSocket).toEqual({ allowed: false, action: 'KILL' });

    const logs = jail.getAuditLog();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      pid: 1234,
      syscallName: 'socket',
      actionTaken: 'KILL',
    });
  });

  it('registers custom seccomp-bpf allowlist profiles', () => {
    const profile = jail.buildSeccompBpfProfile('python-minimal', [
      'read',
      'write',
    ]);
    expect(profile).toEqual({ profileId: 'python-minimal', rulesCount: 2 });

    expect(jail.interceptSyscall(77, 'write', 'python-minimal').allowed).toBe(
      true,
    );
    expect(jail.interceptSyscall(77, 'mmap', 'python-minimal').allowed).toBe(
      false,
    );
  });

  it('falls back to default-safe profile when profileId is unknown', () => {
    expect(jail.interceptSyscall(88, 'exit_group', 'unknown-profile')).toEqual({
      allowed: true,
      action: 'ALLOW',
    });
  });
});
