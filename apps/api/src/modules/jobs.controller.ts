import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JobsService } from '../common/jobs.service.js';
import { RequireScopes } from '../common/auth.types.js';

@ApiTags('jobs')
@Controller('v1/jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @RequireScopes('read')
  @Get()
  async list(@Query('limit') limitStr = '30') {
    const items = await this.jobs.listJobs(Number(limitStr) || 30);
    return { items };
  }

  @RequireScopes('read')
  @Get(':id')
  async getOne(@Param('id') id: string) {
    const item = await this.jobs.getJob(id);
    if (!item) throw new NotFoundException('Job not found');
    return { item };
  }
}
