import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { User } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator.js';
import { OptionalUser } from '../auth/decorators/current-user.decorator.js';
import { clientHash } from '../grading/client-hash.js';
import { PlatformService } from './platform.service.js';
import { CreateReportDto } from './dto/create-report.dto.js';

@ApiTags('Platform')
@Controller()
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly config: ConfigService,
  ) {}

  @Get('platform/status')
  @Public()
  @ApiOperation({ summary: 'Which features are on, and the banner this caller should see' })
  async status(@OptionalUser() user: User | null) {
    const [features, announcement] = await Promise.all([this.platform.features(), this.platform.announcement(user)]);
    return { features, announcement };
  }

  @Post('reports')
  @Public()
  @Throttle({ default: { ttl: 60 * 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Report a bank question or a shared exam to the admins' })
  report(@Req() req: Request, @OptionalUser() user: User | null, @Body() dto: CreateReportDto) {
    const secret = this.config.get<string>('CLIENT_HASH_SECRET') ?? this.config.getOrThrow<string>('CLERK_SECRET_KEY');
    return this.platform.report({ user, clientHash: clientHash(req, secret) }, dto);
  }
}
