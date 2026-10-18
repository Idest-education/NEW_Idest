import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { QuestionsService } from './questions.service.js';
import { ListQuestionsDto } from './dto/list-questions.dto.js';
import { HideQuestionDto } from './dto/hide-question.dto.js';

@ApiTags('Questions')
@Controller('questions')
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'The public question bank, most-answered or newest first' })
  list(@Query() query: ListQuestionsDto) {
    return this.questions.list(query);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'One question, for practice' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.questions.get(id);
  }

  @Patch(':id')
  @Roles('admin')
  @ApiOperation({ summary: 'Hide a question from the bank, or bring it back' })
  setHidden(@Param('id', ParseUUIDPipe) id: string, @Body() dto: HideQuestionDto) {
    return this.questions.setHidden(id, dto.hidden);
  }
}
