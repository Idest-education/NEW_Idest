import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { User } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { GradersService } from './graders.service.js';
import { AnswerGraderDraftDto, CreateGraderDraftDto, SaveGraderDto } from './dto/grader.dto.js';

@ApiTags('Graders')
@Controller('graders')
@Roles('teacher', 'admin')
export class GradersController {
  constructor(private readonly graders: GradersService) {}

  // Draft routes come first, so "drafts" is never read as a grader id.
  @Post('drafts')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: "Start writing a grader from the teacher's description" })
  createDraft(@CurrentUser() user: User, @Body() dto: CreateGraderDraftDto) {
    return this.graders.createDraft(user, dto);
  }

  @Get('drafts/:id')
  @ApiOperation({ summary: 'A draft: pending, questions to answer, ready to review, or failed' })
  getDraft(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.graders.getDraft(user, id);
  }

  @Post('drafts/:id/answers')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: "Answer the AI's questions; it then writes the grader without asking again" })
  answer(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnswerGraderDraftDto) {
    return this.graders.answer(user, id, dto);
  }

  @Post('drafts/:id/save')
  @ApiOperation({ summary: 'Save a reviewed draft as a grader (or its next version)' })
  save(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveGraderDto) {
    return this.graders.save(user, id, dto);
  }

  @Get()
  @ApiOperation({ summary: "The teacher's graders" })
  list(@CurrentUser() user: User) {
    return this.graders.list(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One grader with its latest version and version list' })
  get(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.graders.get(user, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Archive a grader; results it produced keep it' })
  archive(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.graders.archive(user, id);
  }
}
