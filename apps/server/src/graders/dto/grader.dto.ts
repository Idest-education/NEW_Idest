import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** The four score slots every grader fills; a custom grader renames and redefines them. */
export const SLOTS = ['task_response', 'coherence_cohesion', 'lexical_resource', 'grammatical_range_accuracy'] as const;
export const SCALES = [9, 10] as const;

export class CreateGraderDraftDto {
  @ApiProperty({ example: 'Grade 6 paragraph writing' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'Elementary (A2)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  level!: string;

  @ApiProperty({ enum: SCALES, description: 'Top of the scale; scores go from 0 in half steps' })
  @IsIn(SCALES)
  scaleMax!: number;

  @ApiProperty({ description: "The teacher's own description of how to grade" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4_000)
  brief!: string;

  @ApiPropertyOptional({ description: 'Make the result a new version of this grader' })
  @IsOptional()
  @IsUUID()
  graderId?: string;
}

export class AnswerGraderDraftDto {
  @ApiProperty({ description: "One answer per question, in the questions' order" })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MaxLength(1_000, { each: true })
  answers!: string[];
}

export class GraderCriterionDto {
  @IsIn(SLOTS)
  key!: (typeof SLOTS)[number];

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(600)
  description!: string;
}

export class SaveGraderDto {
  @ApiProperty({ description: 'The generated prompt, as the teacher left it after review' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8_000)
  systemPrompt!: string;

  @ApiProperty({ type: [GraderCriterionDto] })
  @IsArray()
  @ArrayMinSize(4)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => GraderCriterionDto)
  criteria!: GraderCriterionDto[];
}
