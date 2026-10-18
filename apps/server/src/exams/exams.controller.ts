import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import type { Request } from 'express';
import type { User } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { imageFileFilter } from '../cloudinary/image-upload.js';
import { clientHash } from '../grading/client-hash.js';
import { Turnstile } from '../grading/turnstile.guard.js';
import { ExamsService } from './exams.service.js';
import { AnswersDto, CreateExamDto, StartAttemptDto, ViolationsDto } from './dto/exam.dto.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

@ApiTags('Exams')
@Controller('exams')
export class ExamsController {
  constructor(
    private readonly exams: ExamsService,
    private readonly config: ConfigService,
  ) {}

  // Public routes first, so "link" and "attempts" are never read as an exam id.

  @Get('link/:token')
  @Public()
  @ApiOperation({ summary: 'What a taker sees before starting; the questions stay hidden' })
  preview(@Param('token') token: string) {
    return this.exams.preview(token);
  }

  @Post('link/:token/attempts')
  @Public()
  @Turnstile('exam')
  // A whole class may start at once from one school IP.
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @ApiOperation({ summary: 'Start an attempt: the server sets the deadline and returns the questions' })
  start(@Req() req: Request, @Param('token') token: string, @Body() dto: StartAttemptDto) {
    const secret = this.config.get<string>('CLIENT_HASH_SECRET') ?? this.config.getOrThrow<string>('CLERK_SECRET_KEY');
    return this.exams.start(token, dto.name, clientHash(req, secret));
  }

  // The attempt id is unguessable and is the taker's only key. These run every few seconds
  // per taker, often many takers behind one IP, so the per-IP throttle is off.

  @Get('attempts/:id')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'The attempt, for a reloaded page' })
  resume(@Param('id', ParseUUIDPipe) id: string) {
    return this.exams.resume(id);
  }

  @Put('attempts/:id/draft')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Autosave the answers' })
  saveDraft(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AnswersDto) {
    return this.exams.saveDraft(id, dto);
  }

  @Post('attempts/:id/violations')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Flag events (left the page, paste…); at the limit the attempt is submitted' })
  flag(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ViolationsDto) {
    return this.exams.flag(id, dto.events);
  }

  @Post('attempts/:id/submit')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Hand in the answers' })
  submit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AnswersDto) {
    return this.exams.submit(id, dto);
  }

  // --- Teacher ---

  @Post()
  @Roles('teacher', 'admin')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('task1Image', { storage: memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES }, fileFilter: imageFileFilter }),
  )
  @ApiOperation({ summary: 'Create an exam and its link' })
  create(@CurrentUser() user: User, @Body() dto: CreateExamDto, @UploadedFile() task1Image?: Express.Multer.File) {
    return this.exams.create(user, dto, task1Image);
  }

  @Get()
  @Roles('teacher', 'admin')
  @ApiOperation({ summary: "The teacher's exams" })
  list(@CurrentUser() user: User) {
    return this.exams.list(user);
  }

  @Get(':id')
  @Roles('teacher', 'admin')
  @ApiOperation({ summary: 'One exam with every attempt and its flags' })
  detail(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.exams.detail(user, id);
  }

  @Post(':id/close')
  @Roles('teacher', 'admin')
  @ApiOperation({ summary: 'Stop new attempts; ones in progress can finish' })
  close(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.exams.close(user, id);
  }
}
