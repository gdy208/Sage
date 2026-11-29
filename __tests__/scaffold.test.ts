import { frenchStrings } from '../src/strings/fr';

describe('French scaffold strings', () => {
  it('defines the Sage app name and a French startup message', () => {
    expect(frenchStrings.appName).toBe('Sage');
    expect(frenchStrings.scaffoldMessage).toMatch(/application mobile/);
  });
});
