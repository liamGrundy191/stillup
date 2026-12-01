import { ConflictException, NotFoundException, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaExceptionFilter } from './prisma-exception.filter.js';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('db', { code, clientVersion: 'test' });

describe('PrismaExceptionFilter', () => {
  const host = {} as ArgumentsHost;
  const handled = vi.spyOn(BaseExceptionFilter.prototype, 'catch').mockImplementation(() => {});
  const filter = new PrismaExceptionFilter();

  afterEach(() => handled.mockClear());

  it('maps a unique violation (P2002) to 409', () => {
    filter.catch(prismaError('P2002'), host);
    expect(handled.mock.calls[0][0]).toBeInstanceOf(ConflictException);
  });

  it('maps a missing record (P2025) to 404', () => {
    filter.catch(prismaError('P2025'), host);
    expect(handled.mock.calls[0][0]).toBeInstanceOf(NotFoundException);
  });

  it('passes other codes through untouched so they become a 500', () => {
    const error = prismaError('P2003');
    filter.catch(error, host);
    expect(handled.mock.calls[0][0]).toBe(error);
  });
});
