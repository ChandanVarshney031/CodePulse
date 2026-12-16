import { randomUUID } from 'node:crypto';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface BookmarkPayload {
  userId: string;
  targetType: 'DEVELOPER' | 'REPOSITORY';
  targetId: string;
  title: string;
  avatarUrl?: string;
  tags?: string[];
  notes?: string;
}

export interface BookmarkRecord extends BookmarkPayload {
  id: string;
  tags: string[];
  createdAt: Date;
}

function isSafeHttpOrRelativeUrl(url?: string): boolean {
  if (!url) return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

@Injectable()
export class BookmarksService {
  constructor(private readonly prisma: PrismaService) {}

  private static bookmarks: BookmarkRecord[] = [];

  static resetForTests(): void {
    BookmarksService.bookmarks = [];
  }

  async getBookmarks(userId: string, tag?: string): Promise<BookmarkRecord[]> {
    const cleanUserId = userId?.trim() || 'user_default';
    let results = BookmarksService.bookmarks.filter((b) => b.userId === cleanUserId);
    if (tag?.trim()) {
      const targetTag = tag.trim().toLowerCase();
      results = results.filter((b) =>
        b.tags.some((t) => t.toLowerCase() === targetTag),
      );
    }
    return [...results].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async createBookmark(data: BookmarkPayload): Promise<BookmarkRecord> {
    const userId = data.userId?.trim() || 'user_default';
    const targetId = data.targetId?.trim();
    const title = data.title?.trim();

    if (data.targetType !== 'DEVELOPER' && data.targetType !== 'REPOSITORY') {
      throw new BadRequestException('targetType must be DEVELOPER or REPOSITORY');
    }
    if (!targetId) {
      throw new BadRequestException('targetId is required');
    }
    if (!title) {
      throw new BadRequestException('title is required');
    }
    if (!isSafeHttpOrRelativeUrl(data.avatarUrl)) {
      throw new BadRequestException('avatarUrl must be an HTTPS or relative path');
    }

    const existing = BookmarksService.bookmarks.find(
      (b) =>
        b.userId === userId &&
        b.targetType === data.targetType &&
        b.targetId.toLowerCase() === targetId.toLowerCase(),
    );
    if (existing) {
      throw new ConflictException('Already bookmarked');
    }

    const cleanTags = Array.isArray(data.tags)
      ? Array.from(new Set(data.tags.map((t) => String(t).trim()).filter(Boolean)))
      : [];

    const newBookmark: BookmarkRecord = {
      userId,
      targetType: data.targetType,
      targetId,
      title,
      avatarUrl: data.avatarUrl?.trim() || undefined,
      tags: cleanTags,
      notes: data.notes?.trim() || undefined,
      id: `bm_${Date.now()}_${randomUUID()}`,
      createdAt: new Date(),
    };
    BookmarksService.bookmarks.unshift(newBookmark);
    return newBookmark;
  }

  async updateNotes(
    id: string,
    notes: string,
    actingUserId?: string,
  ): Promise<BookmarkRecord> {
    const item = BookmarksService.bookmarks.find((b) => b.id === id);
    if (!item) {
      throw new NotFoundException('Bookmark not found');
    }
    if (actingUserId && item.userId !== actingUserId) {
      throw new ForbiddenException('Cannot modify another user bookmark');
    }
    item.notes = notes?.trim() ?? '';
    return item;
  }

  async deleteBookmark(
    id: string,
    actingUserId?: string,
  ): Promise<{ success: true }> {
    const index = BookmarksService.bookmarks.findIndex((b) => b.id === id);
    if (index === -1) {
      throw new NotFoundException('Bookmark not found');
    }
    if (
      actingUserId &&
      BookmarksService.bookmarks[index].userId !== actingUserId
    ) {
      throw new ForbiddenException('Cannot delete another user bookmark');
    }
    BookmarksService.bookmarks.splice(index, 1);
    return { success: true };
  }
}
