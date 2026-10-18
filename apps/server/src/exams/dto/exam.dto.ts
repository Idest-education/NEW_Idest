import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Multipart sends every field as a string; an empty one means "not set". */
const blankToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class CreateExamDto {
  @ApiProperty({ example: 'Mock test, week 6' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ description: 'Task 1 from the question bank (its prompt and chart)' })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsUUID()
  task1QuestionId?: string;

  @ApiPropertyOptional({ description: 'Task 1 written by the teacher; a chart may be uploaded as task1Image' })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(4_000)
  task1Prompt?: string;

  @ApiPropertyOptional()
  @Transform(blankToUndefined)
  @IsOptional()
  @IsUUID()
  task2QuestionId?: string;

  @ApiPropertyOptional()
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(4_000)
  task2Prompt?: string;

  @ApiProperty({ example: 60, description: 'IELTS: 20 for Task 1, 40 for Task 2, 60 for both' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(300)
  durationMinutes!: number;

  @ApiPropertyOptional({ example: 3, description: 'Violations that submit the attempt; omit to only flag' })
  @Transform(blankToUndefined)
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  violationLimit?: number;

  @ApiPropertyOptional({ description: "One of the teacher's custom graders; omitted means IELTS" })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsUUID()
  graderId?: string;
}

export class StartAttemptDto {
  @ApiProperty({ example: 'Nguyễn Văn An' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;
}

export class AnswersDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  task_1?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  task_2?: string;
}

export const VIOLATION_TYPES = ['left_page', 'fullscreen_exit', 'paste', 'copy', 'drop', 'reload'] as const;

export class ViolationDto {
  @IsIn(VIOLATION_TYPES)
  type!: (typeof VIOLATION_TYPES)[number];

  @IsISO8601()
  at!: string;
}

export class ViolationsDto {
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ViolationDto)
  events!: ViolationDto[];
}
