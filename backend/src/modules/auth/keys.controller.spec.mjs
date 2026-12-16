import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('KeysController Route Ordering & Guard Regression (Issue #7776)', () => {
  const controllerPath = path.resolve(
    process.cwd(),
    'backend/src/modules/auth/keys.controller.ts',
  );
  const source = fs.readFileSync(controllerPath, 'utf8');

  it('applies @UseGuards(JwtAuthGuard) on KeysController', () => {
    assert.match(source, /@UseGuards\(JwtAuthGuard\)/);
  });

  it('declares @Get(\'messages\') before @Get(\':userId\') and @Get(\':userId/status\')', () => {
    const messagesIdx = source.indexOf("@Get('messages')");
    const statusIdx = source.indexOf("@Get(':userId/status')");
    const userIdIdx = source.indexOf("@Get(':userId')");

    assert.ok(messagesIdx > -1, '@Get(\'messages\') must exist');
    assert.ok(statusIdx > -1, '@Get(\':userId/status\') must exist');
    assert.ok(userIdIdx > -1, '@Get(\':userId\') must exist');
    assert.ok(messagesIdx < statusIdx, 'messages route must precede :userId/status');
    assert.ok(messagesIdx < userIdIdx, 'messages route must precede :userId');
  });

  it('does not fall back to anonymous-sender or unauthenticated dto.userId', () => {
    assert.equal(source.includes('anonymous-sender'), false);
    assert.match(source, /resolveAuthenticatedUserId/);
    assert.match(source, /ForbiddenException/);
  });
});
