import { migration001 } from './001_init';
import { migration002 } from './002_seeds';

export type { Migration } from './types';

/**
 * Every known migration, ordered by version. To change the schema, add a new
 * file and append it here; never rewrite a migration that has shipped.
 */
export const migrations = [migration001, migration002];
