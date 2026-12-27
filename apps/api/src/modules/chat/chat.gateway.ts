import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { WS_EVENTS, type ChatMessageDto, type ReactionSummaryDto } from '@pakkaxi/shared';
import type { RequestUser } from '../../common/decorators';
import { ACCESS_COOKIE } from '../auth/jwt-auth.guard';
import { ChatService } from './chat.service';

@WebSocketGateway({
  cors: {
    origin: process.env.WEB_ORIGIN || 'http://localhost:3000',
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly chatService: ChatService,
  ) {}

  async handleConnection(client: Socket) {
    const token = this.extractTokenFromSocket(client);
    if (!token) {
      client.data.user = null;
      return;
    }
    try {
      const payload = await this.jwtService.verifyAsync<RequestUser>(token, {
        secret: process.env.JWT_ACCESS_SECRET || 'change-me-access-secret-min-32-chars-dev-only',
      });
      client.data.user = payload;
      client.join(`user:${payload.id}`);
    } catch {
      client.data.user = null;
    }
  }

  async handleDisconnect(client: Socket) {
    const user = client.data.user as RequestUser | null;
    const joinedChannels = (client.data.channels as Set<string> | undefined) ?? new Set<string>();
    if (user) {
      for (const chId of joinedChannels) {
        const members = await this.chatService.trackPresence(chId, user.id, false);
        this.server?.to(`ch:${chId}`).emit(WS_EVENTS.PRESENCE_UPDATE, {
          channelId: chId,
          onlineCount: members.length,
          userIds: members,
        });
      }
    }
  }

  @SubscribeMessage(WS_EVENTS.CHANNEL_JOIN)
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { channelId: string },
  ) {
    const user = client.data.user as RequestUser | null;
    try {
      await this.chatService.assertChannelAccess(payload.channelId, user?.id, false);
      await client.join(`ch:${payload.channelId}`);
      if (!client.data.channels) client.data.channels = new Set<string>();
      (client.data.channels as Set<string>).add(payload.channelId);

      if (user) {
        const members = await this.chatService.trackPresence(payload.channelId, user.id, true);
        this.server.to(`ch:${payload.channelId}`).emit(WS_EVENTS.PRESENCE_UPDATE, {
          channelId: payload.channelId,
          onlineCount: members.length,
          userIds: members,
        });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Forbidden' };
    }
  }

  @SubscribeMessage(WS_EVENTS.CHANNEL_LEAVE)
  async handleLeave(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { channelId: string },
  ) {
    const user = client.data.user as RequestUser | null;
    await client.leave(`ch:${payload.channelId}`);
    (client.data.channels as Set<string> | undefined)?.delete(payload.channelId);
    if (user) {
      const members = await this.chatService.trackPresence(payload.channelId, user.id, false);
      this.server.to(`ch:${payload.channelId}`).emit(WS_EVENTS.PRESENCE_UPDATE, {
        channelId: payload.channelId,
        onlineCount: members.length,
        userIds: members,
      });
    }
    return { ok: true };
  }

  @SubscribeMessage(WS_EVENTS.CHAT_SEND)
  async handleSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { channelId: string; body: string; clientMsgId?: string; replyToId?: string },
  ) {
    const user = client.data.user as RequestUser | null;
    if (!user) return { ok: false, error: 'Authentication required' };
    try {
      const res = await this.chatService.sendMessage(payload.channelId, user.id, {
        body: payload.body,
        clientMsgId: payload.clientMsgId,
        replyToId: payload.replyToId,
      });
      if (!res.duplicate) {
        this.broadcastNewMessage(payload.channelId, res.message);
      }
      return { ok: true, message: res.message };
    } catch (err) {
      this.logger.warn(`WS chat:send rejected: ${err instanceof Error ? err.message : 'err'}`);
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to send message' };
    }
  }

  @SubscribeMessage(WS_EVENTS.CHAT_TYPING)
  async handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { channelId: string; isTyping: boolean },
  ) {
    const user = client.data.user as RequestUser | null;
    if (!user) return;
    try {
      await this.chatService.assertChannelAccess(payload.channelId, user.id, true);
      client.to(`ch:${payload.channelId}`).emit(WS_EVENTS.CHAT_TYPING, {
        channelId: payload.channelId,
        username: user.username,
        isTyping: Boolean(payload.isTyping),
      });
    } catch {
      // silently ignore unauthorized typing indicators
    }
  }

  broadcastNewMessage(channelId: string, message: ChatMessageDto) {
    this.server?.to(`ch:${channelId}`).emit(WS_EVENTS.CHAT_MESSAGE, message);
  }

  broadcastUpdated(channelId: string, message: ChatMessageDto) {
    this.server?.to(`ch:${channelId}`).emit(WS_EVENTS.CHAT_UPDATED, message);
  }

  broadcastDeleted(channelId: string, messageId: string) {
    this.server?.to(`ch:${channelId}`).emit(WS_EVENTS.CHAT_DELETED, { channelId, messageId });
  }

  broadcastReaction(channelId: string, messageId: string, reactions: ReactionSummaryDto[]) {
    this.server?.to(`ch:${channelId}`).emit(WS_EVENTS.CHAT_REACTION, { channelId, messageId, reactions });
  }

  private extractTokenFromSocket(client: Socket): string | null {
    const authToken = client.handshake.auth?.token as string | undefined;
    if (authToken) return authToken;
    const cookieHeader = client.handshake.headers.cookie;
    if (!cookieHeader) return null;
    const match = cookieHeader
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${ACCESS_COOKIE}=`));
    return match ? decodeURIComponent(match.slice(ACCESS_COOKIE.length + 1)) : null;
  }
}
