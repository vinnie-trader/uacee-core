import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

export type ValidationIssue = {
  path: string;
  keyword: string;
  message: string;
  params: Record<string, unknown>;
};
export type ValidationResult = {
  valid: boolean;
  issues: ValidationIssue[];
  schemaVersion: '1.0-draft';
  // Structural validity alone is NEVER execution readiness.
  executionReady: false;
};

const schemaUrl = new URL('../../schemas/evaluation-profile-v1.schema.json', import.meta.url);
const ajv = new Ajv2020({ allErrors: true, strict: true, validateFormats: true });
addFormats(ajv);

// Lazy schema load, cached after first successful read; no network access.
let validatorPromise: Promise<ReturnType<typeof ajv.compile>> | undefined;
async function compiled() {
  validatorPromise ??= (async () => {
    const raw = await readFile(fileURLToPath(schemaUrl), 'utf8');
    const schema: unknown = JSON.parse(raw);
    return ajv.compile(schema);
  })();
  return validatorPromise;
}

export async function validateProfile(profile: unknown): Promise<ValidationResult> {
  const validate = await compiled();
  const valid = !!validate(profile);
  const issues: ValidationIssue[] = valid ? [] : (validate.errors ?? []).map(error => {
    const missing = error.keyword === 'required' && typeof error.params.missingProperty === 'string'
      ? '/' + error.params.missingProperty.replaceAll('~', '~0').replaceAll('/', '~1')
      : '';
    return {
      path: (error.instancePath || '/') + missing,
      keyword: error.keyword,
      message: error.message ?? 'Invalid profile',
      params: { ...error.params }
    };
  });
  return { valid, issues, schemaVersion: '1.0-draft', executionReady: false };
}
