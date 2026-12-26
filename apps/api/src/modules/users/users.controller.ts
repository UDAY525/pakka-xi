import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { updateProfileSchema, type UpdateProfileInput } from '@pakkaxi/shared';
import { CurrentUser, Public, type RequestUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod.pipe';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Public()
  @Get('search')
  search(@Query('q') q = '', @CurrentUser() viewer: RequestUser | null) {
    return this.usersService.searchUsers(q, viewer?.id);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ) {
    return this.usersService.updateMe(user.id, body);
  }

  @Public()
  @Get(':username')
  getProfile(@Param('username') username: string, @CurrentUser() viewer: RequestUser | null) {
    return this.usersService.getProfileByUsername(username, viewer?.id);
  }

  @Post(':id/follow')
  follow(@CurrentUser() user: RequestUser, @Param('id') targetId: string) {
    return this.usersService.follow(user.id, targetId);
  }

  @Delete(':id/follow')
  unfollow(@CurrentUser() user: RequestUser, @Param('id') targetId: string) {
    return this.usersService.unfollow(user.id, targetId);
  }

  @Post(':id/block')
  block(@CurrentUser() user: RequestUser, @Param('id') targetId: string) {
    return this.usersService.block(user.id, targetId);
  }

  @Delete(':id/block')
  unblock(@CurrentUser() user: RequestUser, @Param('id') targetId: string) {
    return this.usersService.unblock(user.id, targetId);
  }
}
