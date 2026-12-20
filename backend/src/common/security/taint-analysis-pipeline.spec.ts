import { TaintAnalysisPipeline } from './taint-analysis-pipeline';

describe('TaintAnalysisPipeline', () => {
  it('detects unsanitized flows and ignores sanitized edges', () => {
    const pipeline = new TaintAnalysisPipeline();
    const findings = pipeline.analyze(
      ['req.body'],
      ['db.query'],
      [
        { from: 'req.body', to: 'rawSql' },
        { from: 'rawSql', to: 'db.query' },
        { from: 'req.body', to: 'safeSql', sanitized: true },
        { from: 'safeSql', to: 'db.query' },
      ],
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toEqual(['req.body', 'rawSql', 'db.query']);
  });
});
