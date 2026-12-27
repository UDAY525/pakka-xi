import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  editMessageSchema,
  sendMessageSchema,
  toggleReactionSchema,
  type EditMessageInput,
  type SendMessageInput,
  type ToggleReactionInput,
} from '@pakkaxi/shared';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';

@ApiTags('Chat')
@Controller()
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly chatGateway: ChatGateway,
  ) {}

  @Public()
  @Get('rooms/:slug/channel')
  roomChannel(@Param('slug') slug: string, @CurrentUser() viewer: RequestUser | null) {
    return this.chatService.getOrCreateRoomChannel(slug, viewer?.id);
  }

  @Public()
  @Get('matches/:id/channel')
  matchChannel(@Param('id') matchId: string) {
    return this.chatService.getOrCreateMatchChannel(matchId);
  }

  @Public()
  @Get('channels/:channelId/messages')
  listMessages(
    @Param('channelId') channelId: string,
    @Query('cursor') cursor: string | undefined,
    @Query('limit') limit: string | undefined,
    @CurrentUser() viewer: RequestUser | null,
  ) {
    return this.chatService.listMessages(channelId, viewer?.id, cursor, limit ? Number(limit) : 30);
  }

  @Public()
  @Get('channels/:channelId/pinned')
  listPinned(@Param('channelId') channelId: string, @CurrentUser() viewer: RequestUser | null) {
    return this.chatService.listPinned(channelId, viewer?.id);
  }

  @Post('channels/:channelId/messages')
  async send(
    @Param('channelId') channelId: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: SendMessageInput,
  ) {
    const res = await this.chatService.sendMessage(channelId, user.id, body);
    if (!res.duplicate) {
      this.chatGateway.broadcastNewMessage(channelId, res.message);
    }
    return res;
  }

  @Patch('messages/:id')
  async edit(
    @Param('id') messageId: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(editMessageSchema)) body: EditMessageInput,
  ) {
    const res = await this.chatService.editMessage(messageId, user.id, body.body);
    this.chatGateway.broadcastUpdated(res.message.channelId, res.message);
    return res;
  }

  @Delete('messages/:id')
  async remove(@Param('id') messageId: string, @CurrentUser() user: RequestUser) {
    const res = await this.chatService.deleteMessage(messageId, user.id, user.role);
    this.chatGateway.broadcastDeleted(res.channelId, messageId);
    return res;
  }

  @Post('messages/:id/reactions')
  async react(
    @Param('id') messageId: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(toggleReactionSchema)) body: ToggleReactionInput,
  ) {
    const res = await this.chatService.toggleReaction(messageId, user.id, body.emoji);
    this.chatGateway.broadcastReaction(res.channelId, messageId, res.reactions);
    return res;
  }

  @Post('messages/:id/pin')
  async pin(@Param('id') messageId: string, @CurrentUser() user: RequestUser) {
    const res = await this.chatService.togglePin(messageId, user.id);
    this.chatGateway.broadcastUpdated(res.message.channelId, res.message);
    return res;
  }
}
