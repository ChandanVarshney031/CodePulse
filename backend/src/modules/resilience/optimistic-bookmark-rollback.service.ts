export interface BookmarkItem {
  id: string;
  title: string;
  bookmarked: boolean;
  bookmarkedAt?: number;
}

export class OptimisticBookmarkRollbackService {
  private bookmarks = new Map<string, BookmarkItem>();
  private versions = new Map<string, number>();

  public initialize(items: BookmarkItem[] = []): void {
    this.bookmarks.clear();
    this.versions.clear();
    for (const item of items) {
      if (item && typeof item.id === 'string' && item.id.trim().length > 0) {
        this.bookmarks.set(item.id, { ...item });
        this.versions.set(item.id, 0);
      }
    }
  }

  public toggleBookmarkOptimistic(id: string): {
    previousState: BookmarkItem | null;
    optimisticState: BookmarkItem;
    mutationVersion: number;
  } {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('Bookmark id must be a non-empty string');
    }

    const existing = this.bookmarks.get(id);
    const previousState = existing ? { ...existing } : null;

    const updated: BookmarkItem = existing
      ? {
          ...existing,
          bookmarked: !existing.bookmarked,
          bookmarkedAt: !existing.bookmarked ? Date.now() : undefined,
        }
      : { id, title: 'Item ' + id, bookmarked: true, bookmarkedAt: Date.now() };

    const mutationVersion = (this.versions.get(id) ?? 0) + 1;
    this.versions.set(id, mutationVersion);
    this.bookmarks.set(id, updated);

    return {
      previousState,
      optimisticState: { ...updated },
      mutationVersion,
    };
  }

  public rollback(
    id: string,
    previousState: BookmarkItem | null,
    expectedVersion?: number,
  ): boolean {
    if (
      expectedVersion !== undefined &&
      this.versions.get(id) !== expectedVersion
    ) {
      return false;
    }

    if (previousState) {
      this.bookmarks.set(id, { ...previousState });
    } else {
      this.bookmarks.delete(id);
    }
    return true;
  }

  public getBookmark(id: string): BookmarkItem | undefined {
    const existing = this.bookmarks.get(id);
    return existing ? { ...existing } : undefined;
  }

  public getAll(): BookmarkItem[] {
    return Array.from(this.bookmarks.values()).map((item) => ({ ...item }));
  }
}
