import { QueryFailedError } from 'typeorm';

export function isConstraintError(error: unknown, code: string, constraint: string): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driver = error.driverError as { code?: string; constraint?: string };
  return driver.code === code && driver.constraint === constraint;
}
