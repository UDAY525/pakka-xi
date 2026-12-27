import { createHash, randomBytes } from 'crypto';
import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthUserDto, DevLoginInput } from '@pakkaxi/shared';
import { getJwtAccessSecret } from '../../common/env.validation';
import { PrismaService } from '../../common/prisma.module';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  user: AuthUserDto;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  isDevAuthEnabled(): boolean {
    return process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEV_AUTH === 'true';
  }

  async devLogin(input: DevLoginInput, userAgent?: string, ipAddress?: string): Promise<TokenPair> {
    if (!this.isDevAuthEnabled()) {
      throw new NotFoundException('Dev authentication is disabled');
    }

    const email = input.email.toLowerCase().trim();
    let user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: { include: { favouriteTeam: true } } },
    });

    if (!user) {
      const baseUsername =
        input.username ??
        email
          .split('@')[0]!
          .replace(/[^a-zA-Z0-9_]/g, '_')
          .toLowerCase()
          .slice(0, 18);
      const uniqueUsername = await this.ensureUniqueUsername(baseUsername || 'fan');
      const favTeam = input.favouriteTeamCode
        ? await this.prisma.team.findUnique({ where: { code: input.favouriteTeamCode.toUpperCase() } })
        : null;

      user = await this.prisma.user.create({
        data: {
          email,
          username: uniqueUsername,
          onboardingComplete: true,
          profile: {
            create: {
              displayName: input.displayName ?? uniqueUsername,
              favouriteTeamId: favTeam?.id ?? null,
            },
          },
          preferences: {
            create: {},
          },
        },
        include: { profile: { include: { favouriteTeam: true } } },
      });
    }

    return this.issueSessionTokens(user.id, userAgent, ipAddress);
  }

  async handleGoogleProfile(
    profile: { googleId: string; email: string; displayName: string; avatarUrl?: string },
    userAgent?: string,
    ipAddress?: string,
  ): Promise<TokenPair> {
    const email = profile.email.toLowerCase().trim();
    let user = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId: profile.googleId }, { email }],
      },
      include: { profile: { include: { favouriteTeam: true } } },
    });

    if (!user) {
      const base = email
        .split('@')[0]!
        .replace(/[^a-zA-Z0-9_]/g, '_')
        .toLowerCase()
        .slice(0, 18);
      const username = await this.ensureUniqueUsername(base || 'cricketer');
      user = await this.prisma.user.create({
        data: {
          email,
          googleId: profile.googleId,
          username,
          onboardingComplete: false,
          profile: {
            create: {
              displayName: profile.displayName || username,
              avatarUrl: profile.avatarUrl ?? null,
            },
          },
          preferences: {
            create: {},
          },
        },
        include: { profile: { include: { favouriteTeam: true } } },
      });
    } else if (!user.googleId) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: profile.googleId },
        include: { profile: { include: { favouriteTeam: true } } },
      });
    }

    return this.issueSessionTokens(user.id, userAgent, ipAddress);
  }

  async refresh(refreshToken: string, userAgent?: string, ipAddress?: string): Promise<TokenPair> {
    if (!refreshToken) {
      throw new UnauthorizedException('Missing refresh token');
    }
    const tokenHash = this.hashToken(refreshToken);
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.deletedAt) {
      throw new UnauthorizedException('Refresh token invalid or expired');
    }

    // Rotate refresh token: revoke old session and issue a fresh pair
    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    return this.issueSessionTokens(session.userId, userAgent, ipAddress);
  }

  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;
    const tokenHash = this.hashToken(refreshToken);
    await this.prisma.session.updateMany({
      where: { refreshTokenHash: tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async getMe(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: { include: { favouriteTeam: true } } },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Account not found');
    }
    return this.toAuthUserDto(user);
  }

  async issueSessionTokens(userId: string, userAgent?: string, ipAddress?: string): Promise<TokenPair> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { profile: { include: { favouriteTeam: true } } },
    });

    const accessToken = await this.jwtService.signAsync(
      {
        id: user.id,
        email: user.email,
        username: user.username,
        role: user.role,
      },
      {
        secret: getJwtAccessSecret(),
        expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
      },
    );

    const rawRefresh = randomBytes(48).toString('base64url');
    const refreshHash = this.hashToken(rawRefresh);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: refreshHash,
        userAgent: userAgent?.slice(0, 200),
        ipAddress: ipAddress?.slice(0, 64),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      user: this.toAuthUserDto(user),
    };
  }

  private toAuthUserDto(user: {
    id: string;
    email: string;
    username: string;
    onboardingComplete: boolean;
    profile: {
      displayName: string;
      avatarUrl: string | null;
      coverImageUrl: string | null;
      bio: string | null;
      isPrivate: boolean;
      favouriteTeam: {
        id: string;
        code: string;
        name: string;
        shortName: string;
        primaryColor: string;
        secondaryColor: string;
        city: string;
      } | null;
    } | null;
  }): AuthUserDto {
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.profile?.displayName ?? user.username,
      avatarUrl: user.profile?.avatarUrl ?? null,
      coverImageUrl: user.profile?.coverImageUrl ?? null,
      bio: user.profile?.bio ?? null,
      isPrivate: user.profile?.isPrivate ?? false,
      onboardingComplete: user.onboardingComplete,
      favouriteTeam: user.profile?.favouriteTeam
        ? {
            id: user.profile.favouriteTeam.id,
            code: user.profile.favouriteTeam.code,
            name: user.profile.favouriteTeam.name,
            shortName: user.profile.favouriteTeam.shortName,
            primaryColor: user.profile.favouriteTeam.primaryColor,
            secondaryColor: user.profile.favouriteTeam.secondaryColor,
            city: user.profile.favouriteTeam.city,
          }
        : null,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async ensureUniqueUsername(base: string): Promise<string> {
    const clean = base.replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'fan';
    const existing = await this.prisma.user.findUnique({ where: { username: clean } });
    if (!existing) return clean;
    for (let i = 0; i < 5; i++) {
      const candidate = `${clean}_${Math.floor(100 + Math.random() * 899)}`;
      const taken = await this.prisma.user.findUnique({ where: { username: candidate } });
      if (!taken) return candidate;
    }
    return `${clean}_${Date.now().toString().slice(-4)}`;
  }
}
