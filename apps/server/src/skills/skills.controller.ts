import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { SkillsService } from './skills.service.js';

@ApiTags('Learner skills')
@Controller('skills')
export class SkillsController {
  constructor(private readonly skills: SkillsService) {}

  @Get('profile')
  @Roles('learner')
  @ApiOperation({ summary: "The signed-in learner's writing profile" })
  profile(@CurrentUser() user: User) {
    return this.skills.profile(user);
  }

  @Get('note/:id')
  @Roles('learner')
  @ApiOperation({ summary: 'What this learner should fix first in one of their essays' })
  note(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.skills.note(user, id);
  }
}
