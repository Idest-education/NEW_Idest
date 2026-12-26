import { Module } from '@nestjs/common';
import { GradingController } from './grading.controller.js';
import { GradingService } from './grading.service.js';
import { ChatService } from './chat.service.js';
import { IntakeModule } from '../intake/intake.module.js';
import { SkillsModule } from '../skills/skills.module.js';

@Module({
  imports: [IntakeModule, SkillsModule],
  controllers: [GradingController],
  providers: [GradingService, ChatService],
  exports: [GradingService],
})
export class GradingModule {}
