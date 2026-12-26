import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export interface RequestUser {
  id: string;
  email: string;
  username: string;
  role: string;
}

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestUser | null => {
    const request = ctx.switchToHttp().getRequest();
    return (request.user as RequestUser) ?? null;
  },
);
