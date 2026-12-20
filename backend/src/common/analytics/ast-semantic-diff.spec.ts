import { AstNormalizedSemanticDiff } from './ast-semantic-diff';

describe('AstNormalizedSemanticDiff', () => {
  it('treats whitespace/comment-only changes as semantically equivalent', () => {
    const differ = new AstNormalizedSemanticDiff();
    const res = differ.diff(
      'const x = 1; // comment\nreturn x;',
      '/* header */ const   x = 1; return x;',
    );
    expect(res.equivalent).toBe(true);
  });
});
