import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BookmarksService } from './bookmarks.service';
import type { BookmarkPayload } from './bookmarks.service';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
  };
}

@ApiTags('bookmarks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('bookmarks')
export class BookmarksController {
  constructor(private readonly bookmarksService: BookmarksService) {}

  private resolveUserId(req: AuthenticatedRequest | undefined): string {
    const authUserId = req?.user?.id ?? req?.user?.userId ?? req?.user?.sub;
    if (!authUserId) {
      throw new UnauthorizedException('Authenticated user claim is required');
    }
    return authUserId;
  }

  @Get()
  getBookmarks(
    @Request() req: AuthenticatedRequest,
    @Query('tag') tag?: string,
  ) {
    return this.bookmarksService.getBookmarks(this.resolveUserId(req), tag);
  }

  @Post()
  createBookmark(
    @Request() req: AuthenticatedRequest,
    @Body() data: BookmarkPayload,
  ) {
    const userId = this.resolveUserId(req);
    return this.bookmarksService.createBookmark({ ...data, userId });
  }

  @Patch(':id/notes')
  updateNotes(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body('notes') notes: string,
  ) {
    return this.bookmarksService.updateNotes(
      id,
      notes,
      this.resolveUserId(req),
    );
  }

  @Delete(':id')
  deleteBookmark(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.bookmarksService.deleteBookmark(id, this.resolveUserId(req));
  }
}
