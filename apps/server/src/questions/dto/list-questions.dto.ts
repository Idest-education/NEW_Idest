import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TaskType } from '@prisma/client';
import { PageQueryDto } from '../../grading/dto/page-query.dto.js';

export class ListQuestionsDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: TaskType })
  @IsOptional()
  @IsEnum(TaskType)
  taskType?: TaskType;

  @ApiPropertyOptional({ description: 'Words to look for in the prompt' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({ enum: ['popular', 'new'], description: 'popular: most answered first (default); new: newest first' })
  @IsOptional()
  @IsIn(['popular', 'new'])
  sort?: 'popular' | 'new';
}
