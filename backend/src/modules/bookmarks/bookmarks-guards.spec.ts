jest.mock('./bookmarks.service', () => ({
  BookmarksService: class BookmarksService {},
}));

import 'reflect-metadata';
import { UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { BookmarksController } from './bookmarks.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('BookmarksController Guards & Scoping (#7983)', () => {
  it('enforces JwtAuthGuard across BookmarksController', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      BookmarksController,
    ) as unknown[];
    expect(guards).toEqual([JwtAuthGuard]);
  });

  it('scopes bookmark queries and mutations strictly by verified JWT userId', () => {
    const getBookmarks = jest.fn(() => []);
    const updateNotes = jest.fn();
    const deleteBookmark = jest.fn();
    const controller = new BookmarksController({
      getBookmarks,
      updateNotes,
      deleteBookmark,
    } as never);

    expect(() => controller.getBookmarks({ user: {} })).toThrow(
      UnauthorizedException,
    );

    controller.getBookmarks({ user: { id: 'user-1' } }, 'ts');
    expect(getBookmarks).toHaveBeenCalledWith('user-1', 'ts');

    controller.updateNotes({ user: { id: 'user-1' } }, 'bm-1', 'note');
    expect(updateNotes).toHaveBeenCalledWith('bm-1', 'note', 'user-1');

    controller.deleteBookmark({ user: { id: 'user-1' } }, 'bm-1');
    expect(deleteBookmark).toHaveBeenCalledWith('bm-1', 'user-1');
  });
});
