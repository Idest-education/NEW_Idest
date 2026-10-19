import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReportEntity } from '@prisma/client';
import { REPORT_REASONS } from '../platform.service.js';

export class CreateReportDto {
  @ApiProperty({ enum: ReportEntity })
  @IsEnum(ReportEntity)
  entityType!: ReportEntity;

  @ApiProperty()
  @IsUUID()
  entityId!: string;

  @ApiProperty({ enum: REPORT_REASONS })
  @IsIn(REPORT_REASONS)
  reason!: string;

  @ApiPropertyOptional({ description: 'What is wrong, in the reporter’s words' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;
}
