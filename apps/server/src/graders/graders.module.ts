import { Global, Module } from '@nestjs/common';
import { GradersController } from './graders.controller.js';
import { GradersService } from './graders.service.js';

/** Global: grading, batches and exams resolve the grader a teacher picked. */
@Global()
@Module({
  controllers: [GradersController],
  providers: [GradersService],
  exports: [GradersService],
})
export class GradersModule {}
