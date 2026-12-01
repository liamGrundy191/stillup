import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators.js';
import type { PublicUser } from '../users/users.service.js';
import {
  createMonitorSchema,
  updateMonitorSchema,
  type CreateMonitor,
  type UpdateMonitor,
} from './monitors.schemas.js';
import { MonitorsService } from './monitors.service.js';

@Controller('monitors')
export class MonitorsController {
  constructor(private readonly monitorsService: MonitorsService) {}

  @Post()
  async create(
    @CurrentUser() user: PublicUser,
    @Body({ schema: createMonitorSchema }) input: CreateMonitor,
  ) {
    return await this.monitorsService.create(user.id, input);
  }

  @Get()
  async findAll(@CurrentUser() user: PublicUser) {
    return await this.monitorsService.findAll(user.id);
  }

  @Get(':id')
  async findOne(@CurrentUser() user: PublicUser, @Param('id') id: string) {
    return await this.monitorsService.findOne(id, user.id);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: PublicUser,
    @Param('id') id: string,
    @Body({ schema: updateMonitorSchema }) changes: UpdateMonitor,
  ) {
    return await this.monitorsService.update(user.id, id, changes);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: PublicUser, @Param('id') id: string) {
    return await this.monitorsService.remove(id, user.id);
  }
}
