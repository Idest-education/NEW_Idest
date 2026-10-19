import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ModelStatus, ReportStatus, TaskType, UserStatus } from '@prisma/client';
import { PageQueryDto } from '../../grading/dto/page-query.dto.js';
import { AUDIENCES, FEATURES } from '../../platform/platform.service.js';

/** Roles an admin may hand out; legacy class students are not created any more. */
export const ASSIGNABLE_ROLES = ['teacher', 'learner', 'admin'] as const;

export class ListUsersDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Words in the email or name' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({ enum: ['student', ...ASSIGNABLE_ROLES] })
  @IsOptional()
  @IsIn(['student', ...ASSIGNABLE_ROLES])
  role?: string;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class SetRoleDto {
  @ApiProperty({ enum: ASSIGNABLE_ROLES })
  @IsIn(ASSIGNABLE_ROLES)
  role!: (typeof ASSIGNABLE_ROLES)[number];
}

export class DeleteUserDto {
  @ApiProperty({ description: "The user's email, typed again to confirm" })
  @IsEmail()
  confirmEmail!: string;
}

export class ListAdminQuestionsDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: TaskType })
  @IsOptional()
  @IsEnum(TaskType)
  taskType?: TaskType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({ enum: ['all', 'visible', 'hidden'] })
  @IsOptional()
  @IsIn(['all', 'visible', 'hidden'])
  shown?: 'all' | 'visible' | 'hidden';
}

export class CreateQuestionDto {
  @ApiProperty({ enum: TaskType })
  @IsEnum(TaskType)
  taskType!: TaskType;

  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(4000)
  promptText!: string;
}

export class MergeQuestionDto {
  @ApiProperty({ description: 'The question that keeps the essays' })
  @IsUUID()
  intoId!: string;
}

export class ListReportsDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ReportStatus })
  @IsOptional()
  @IsEnum(ReportStatus)
  status?: ReportStatus;
}

export class ResolveReportDto {
  @ApiProperty({ enum: ['resolved', 'dismissed'] })
  @IsIn(['resolved', 'dismissed'])
  status!: 'resolved' | 'dismissed';
}

export class SearchPageDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}

export class SetModelStatusDto {
  @ApiProperty({ enum: ModelStatus })
  @IsEnum(ModelStatus)
  status!: ModelStatus;
}

export class AuditQueryDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ description: 'Exact event type, e.g. admin.user_suspended' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  eventType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  entityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class BlockClientDto {
  @ApiProperty()
  @IsString()
  @Length(64, 64)
  clientHash!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateAnnouncementDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  message!: string;

  @ApiProperty({ enum: AUDIENCES })
  @IsIn(AUDIENCES)
  audience!: (typeof AUDIENCES)[number];
}

export class SetFeatureDto {
  @ApiProperty({ enum: FEATURES })
  @IsIn(FEATURES)
  key!: (typeof FEATURES)[number];

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}
