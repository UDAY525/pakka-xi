import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createRoomSchema,
  updateRoomMemberRoleSchema,
  updateRoomSchema,
  type CreateRoomInput,
  type UpdateRoomInput,
} from '@pakkaxi/shared';
import { RoomMemberRole } from '@pakkaxi/database';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { RoomsService } from './rooms.service';

@ApiTags('Rooms')
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Public()
  @Get()
  list(@Query('q') q: string | undefined, @CurrentUser() viewer: RequestUser | null) {
    return this.roomsService.listRooms(q, viewer?.id);
  }

  @Get('me')
  mine(@CurrentUser() user: RequestUser) {
    return this.roomsService.listMyRooms(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(createRoomSchema)) body: CreateRoomInput,
  ) {
    return this.roomsService.createRoom(user.id, body);
  }

  @Post('join/:code')
  joinByCode(@CurrentUser() user: RequestUser, @Param('code') code: string) {
    return this.roomsService.joinByCode(code, user.id);
  }

  @Public()
  @Get(':slug')
  getOne(@Param('slug') slug: string, @CurrentUser() viewer: RequestUser | null) {
    return this.roomsService.getRoomBySlug(slug, viewer?.id);
  }

  @Patch(':slug')
  update(
    @Param('slug') slug: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(updateRoomSchema)) body: UpdateRoomInput,
  ) {
    return this.roomsService.updateRoom(slug, user.id, body);
  }

  @Post(':slug/join')
  join(@Param('slug') slug: string, @CurrentUser() user: RequestUser) {
    return this.roomsService.joinPublicRoom(slug, user.id);
  }

  @Post(':slug/leave')
  leave(@Param('slug') slug: string, @CurrentUser() user: RequestUser) {
    return this.roomsService.leaveRoom(slug, user.id);
  }

  @Patch(':slug/members/:userId')
  updateMemberRole(
    @Param('slug') slug: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(updateRoomMemberRoleSchema)) body: { role: RoomMemberRole },
  ) {
    return this.roomsService.updateMemberRole(slug, user.id, targetUserId, body.role);
  }
}
