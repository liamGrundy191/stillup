import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../auth/decorators.js';

@UseGuards(ThrottlerGuard)
@Controller('demo')
export class DemoController {
  private failing = false;

  @SkipThrottle()
  @Public()
  @Get('flaky')
  flaky() {
    if (this.failing) {
      throw new ServiceUnavailableException('down');
    }
    return 'ok';
  }

  @Post('flaky/toggle')
  @HttpCode(HttpStatus.OK)
  toggle() {
    this.failing = !this.failing;
    return { failing: this.failing };
  }
}
