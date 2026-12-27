import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createCommentSchema,
  createPostSchema,
  toggleReactionSchema,
  votePollSchema,
  type CreateCommentInput,
  type CreatePostInput,
  type ToggleReactionInput,
  type VotePollInput,
} from '@pakkaxi/shared';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { FeedService } from './feed.service';

@ApiTags('Feed')
@Controller()
export class FeedController {
  constructor(private readonly feedService: FeedService) {}

  @Public()
  @Get('feed')
  feed(
    @Query('tab') tab: 'following' | 'community' | 'room' | 'match' = 'community',
    @Query('roomId') roomId: string | undefined,
    @Query('matchId') matchId: string | undefined,
    @Query('cursor') cursor: string | undefined,
    @Query('limit') limit: string | undefined,
    @CurrentUser() viewer: RequestUser | null,
  ) {
    return this.feedService.getFeed({
      tab,
      viewerId: viewer?.id,
      roomId,
      matchId,
      cursor,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Post('posts')
  create(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(createPostSchema)) body: CreatePostInput,
  ) {
    return this.feedService.createPost(user.id, body);
  }

  @Delete('posts/:id')
  remove(@Param('id') id: string, @CurrentUser() user: RequestUser) {
    return this.feedService.deletePost(id, user.id, user.role);
  }

  @Post('posts/:id/reactions')
  react(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(toggleReactionSchema)) body: ToggleReactionInput,
  ) {
    return this.feedService.toggleReaction(id, user.id, body.emoji);
  }

  @Public()
  @Get('posts/:id/comments')
  comments(@Param('id') id: string, @CurrentUser() viewer: RequestUser | null) {
    return this.feedService.listComments(id, viewer?.id);
  }

  @Post('posts/:id/comments')
  addComment(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(createCommentSchema)) body: CreateCommentInput,
  ) {
    return this.feedService.addComment(id, user.id, body);
  }

  @Post('polls/:id/vote')
  vote(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(votePollSchema)) body: VotePollInput,
  ) {
    return this.feedService.votePoll(id, user.id, body.optionId);
  }
}
