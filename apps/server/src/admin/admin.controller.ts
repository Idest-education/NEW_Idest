import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import type { User } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { imageFileFilter } from '../cloudinary/image-upload.js';
import { PageQueryDto } from '../grading/dto/page-query.dto.js';
import { HideQuestionDto } from '../questions/dto/hide-question.dto.js';
import { AdminService } from './admin.service.js';
import {
  AuditQueryDto,
  BlockClientDto,
  CreateAnnouncementDto,
  CreateQuestionDto,
  DeleteUserDto,
  ListAdminQuestionsDto,
  ListReportsDto,
  ListUsersDto,
  MergeQuestionDto,
  ResolveReportDto,
  SearchPageDto,
  SetFeatureDto,
  SetModelStatusDto,
  SetRoleDto,
} from './dto/admin.dto.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

@ApiTags('Admin')
@Controller('admin')
@Roles('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  // Users

  @Get('users')
  users(@Query() query: ListUsersDto) {
    return this.admin.users(query);
  }

  @Get('users/:id')
  user(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.user(id);
  }

  @Get('users/:id/submissions')
  userSubmissions(@Param('id', ParseUUIDPipe) id: string, @Query() query: PageQueryDto) {
    return this.admin.userSubmissions(id, query);
  }

  @Patch('users/:id/role')
  setRole(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRoleDto) {
    return this.admin.setRole(me, id, dto);
  }

  @Post('users/:id/suspend')
  @HttpCode(HttpStatus.OK)
  suspend(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.setSuspended(me, id, true);
  }

  @Post('users/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivate(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.setSuspended(me, id, false);
  }

  @Delete('users/:id')
  deleteUser(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DeleteUserDto) {
    return this.admin.deleteUser(me, id, dto.confirmEmail);
  }

  @Post('users/:id/impersonate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'One-time link that signs in as the user for 30 minutes; logged' })
  impersonate(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.impersonate(me, id);
  }

  // Essays

  @Get('submissions/:id')
  @ApiOperation({ summary: 'Any essay with its scores and history, read-only; every view is logged' })
  submission(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.submission(me, id);
  }

  // Question bank

  @Get('questions')
  questions(@Query() query: ListAdminQuestionsDto) {
    return this.admin.questions(query);
  }

  @Post('questions')
  @ApiConsumes('multipart/form-data', 'application/json')
  @UseInterceptors(
    FileInterceptor('image', { storage: memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES }, fileFilter: imageFileFilter }),
  )
  createQuestion(@CurrentUser() me: User, @Body() dto: CreateQuestionDto, @UploadedFile() image?: Express.Multer.File) {
    return this.admin.createQuestion(me, dto, image);
  }

  @Patch('questions/:id')
  setQuestionHidden(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: HideQuestionDto) {
    return this.admin.setQuestionHidden(me, id, dto.hidden);
  }

  @Post('questions/:id/merge')
  @HttpCode(HttpStatus.OK)
  mergeQuestion(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MergeQuestionDto) {
    return this.admin.mergeQuestion(me, id, dto.intoId);
  }

  // Moderation

  @Get('reports')
  reports(@Query() query: ListReportsDto) {
    return this.admin.reports(query);
  }

  @Patch('reports/:id')
  resolveReport(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveReportDto) {
    return this.admin.resolveReport(me, id, dto.status);
  }

  @Get('exams')
  exams(@Query() query: SearchPageDto) {
    return this.admin.exams(query);
  }

  @Post('exams/:id/close')
  @HttpCode(HttpStatus.OK)
  closeExam(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.closeExam(me, id);
  }

  @Get('graders')
  graders(@Query() query: SearchPageDto) {
    return this.admin.graders(query);
  }

  @Post('graders/:id/archive')
  @HttpCode(HttpStatus.OK)
  archiveGrader(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.archiveGrader(me, id);
  }

  // AI model versions

  @Get('models')
  models() {
    return this.admin.models();
  }

  @Patch('models/:id')
  setModelStatus(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetModelStatusDto) {
    return this.admin.setModelStatus(me, id, dto.status);
  }

  // Numbers

  @Get('activity')
  activity(@Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number) {
    return this.admin.activity(Math.min(Math.max(days, 1), 365));
  }

  @Get('survey')
  survey() {
    return this.admin.survey();
  }

  // Audit log

  @Get('audit')
  auditLog(@Query() query: AuditQueryDto) {
    return this.admin.auditLog(query);
  }

  @Get('audit/event-types')
  eventTypes() {
    return this.admin.eventTypes();
  }

  // Abuse

  @Get('abuse/clients')
  heavyClients(@Query('hours', new DefaultValuePipe(24), ParseIntPipe) hours: number) {
    return this.admin.heavyClients(Math.min(Math.max(hours, 1), 24 * 30));
  }

  @Get('abuse/blocks')
  blocks() {
    return this.admin.blocks();
  }

  @Post('abuse/blocks')
  block(@CurrentUser() me: User, @Body() dto: BlockClientDto) {
    return this.admin.block(me, dto.clientHash, dto.reason);
  }

  @Delete('abuse/blocks/:clientHash')
  unblock(@CurrentUser() me: User, @Param('clientHash') clientHash: string) {
    return this.admin.unblock(me, clientHash);
  }

  // Banner and switches

  @Get('announcements')
  announcements() {
    return this.admin.announcements();
  }

  @Post('announcements')
  announce(@CurrentUser() me: User, @Body() dto: CreateAnnouncementDto) {
    return this.admin.announce(me, dto.message, dto.audience);
  }

  @Post('announcements/:id/end')
  @HttpCode(HttpStatus.OK)
  endAnnouncement(@CurrentUser() me: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.endAnnouncement(me, id);
  }

  @Get('features')
  features() {
    return this.admin.features();
  }

  @Put('features')
  setFeature(@CurrentUser() me: User, @Body() dto: SetFeatureDto) {
    return this.admin.setFeature(me, dto.key, dto.enabled);
  }
}
