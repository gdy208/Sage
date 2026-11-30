import { migration001 } from './001_init';

export type { Migration } from './types';

/**
 * Every known migration, ordered by version. To change the schema, add a new
 * file and append it here; never rewrite a migration that has shipped.
 */
export const migrations = [migration001];
