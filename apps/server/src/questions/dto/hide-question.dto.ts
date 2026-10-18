import { IsBoolean } from 'class-validator';

export class HideQuestionDto {
  @IsBoolean()
  hidden!: boolean;
}
