import { CredentialsService } from './credentials.service';

describe('CredentialsService (#7960)', () => {
  const service = new CredentialsService();

  it('verifies authentic signatures and rejects same-length tampered or wrong-length signatures', () => {
    const cred = service.generateDeveloperCV('user-1', {
      username: 'alice',
      name: 'Alice',
      eloRating: 1500,
      totalCommits: 42,
      pullRequestsMerged: 10,
      topLanguages: ['TypeScript'],
      achievements: ['Streak 7'],
    });

    expect(
      service.verifyCredential(cred.credentialHash, cred.signature),
    ).toEqual({
      verified: true,
      status: 'VALID',
    });

    const forged =
      (cred.signature[0] === 'a' ? 'b' : 'a') + cred.signature.slice(1);
    expect(service.verifyCredential(cred.credentialHash, forged)).toEqual({
      verified: false,
      status: 'TAMPERED',
    });

    expect(service.verifyCredential(cred.credentialHash, 'short')).toEqual({
      verified: false,
      status: 'TAMPERED',
    });
  });
});
