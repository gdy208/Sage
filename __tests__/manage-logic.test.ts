import { CategoryInUseError } from '../src/db/repositories/categories';
import { WalletInUseError } from '../src/db/repositories/wallets';
import { formatFcfa } from '../src/domain/format';
import { frenchStrings } from '../src/strings/fr';
import {
  archiveWalletWarning,
  buildCategorySheetInput,
  buildEditValue,
  buildWalletSheetInput,
  deletionRefusalMessage,
  isExactlyOneEmoji,
  manageMessage,
  needsArchiveWarning,
  validateCategorySheetDraft,
  validateEditValue,
  validateWalletSheetDraft,
  type CategorySheetDraft,
  type WalletSheetDraft,
} from '../src/screens/manageLogic';

const TODAY = '2026-11-30';

function walletDraft(overrides: Partial<WalletSheetDraft> = {}): WalletSheetDraft {
  return {
    name: 'Épargne',
    emoji: '💰',
    amountText: '25 000',
    openingDateText: TODAY,
    ...overrides,
  };
}

function categoryDraft(overrides: Partial<CategorySheetDraft> = {}): CategorySheetDraft {
  return { type: 'expense', name: 'Alimentation', emoji: '🍞', ...overrides };
}

describe('isExactlyOneEmoji', () => {
  it('accepts one emoji alone and with a variation selector, skin tone, ZWJ sequence, flag or keycap', () => {
    expect(isExactlyOneEmoji('💰')).toBe(true);
    expect(isExactlyOneEmoji('❤️')).toBe(true);
    expect(isExactlyOneEmoji('👍🏽')).toBe(true);
    expect(isExactlyOneEmoji('👩‍💻')).toBe(true);
    expect(isExactlyOneEmoji('🇫🇷')).toBe(true);
    expect(isExactlyOneEmoji('5️⃣')).toBe(true);
    // Surrounding whitespace is trimmed, not rejected.
    expect(isExactlyOneEmoji('  💰  ')).toBe(true);
  });

  it('rejects an empty field, several emoji, or any text mixed with an emoji', () => {
    expect(isExactlyOneEmoji('')).toBe(false);
    expect(isExactlyOneEmoji('   ')).toBe(false);
    expect(isExactlyOneEmoji('abc')).toBe(false);
    expect(isExactlyOneEmoji('10 000')).toBe(false);
    expect(isExactlyOneEmoji('💰💰')).toBe(false);
    expect(isExactlyOneEmoji('💰💰💰')).toBe(false);
    expect(isExactlyOneEmoji('💰 x')).toBe(false);
    expect(isExactlyOneEmoji('x 💰')).toBe(false);
    expect(isExactlyOneEmoji('portefeuille💰')).toBe(false);
  });
});

describe('validateWalletSheetDraft', () => {
  it('accepts a complete draft dated today', () => {
    expect(validateWalletSheetDraft(walletDraft(), TODAY)).toBeUndefined();
  });

  it('accepts a past opening date and rejects a future or impossible one', () => {
    expect(validateWalletSheetDraft(walletDraft({ openingDateText: '2026-11-01' }), TODAY)).toBeUndefined();
    expect(validateWalletSheetDraft(walletDraft({ openingDateText: '2026-12-01' }), TODAY)).toBe(
      'date_in_future',
    );
    expect(validateWalletSheetDraft(walletDraft({ openingDateText: '2026-02-30' }), TODAY)).toBe(
      'date_invalid',
    );
    expect(validateWalletSheetDraft(walletDraft({ openingDateText: '' }), TODAY)).toBe('emptyDate');
  });

  it('reports an empty name or an empty emoji field', () => {
    expect(validateWalletSheetDraft(walletDraft({ name: '   ' }), TODAY)).toBe('nameEmpty');
    expect(validateWalletSheetDraft(walletDraft({ emoji: '' }), TODAY)).toBe('emojiEmpty');
    expect(validateWalletSheetDraft(walletDraft({ emoji: '  ' }), TODAY)).toBe('emojiEmpty');
  });

  it('requires exactly one emoji in the emoji field', () => {
    expect(validateWalletSheetDraft(walletDraft({ emoji: 'abc' }), TODAY)).toBe('emojiNotSingle');
    expect(validateWalletSheetDraft(walletDraft({ emoji: '💰💰' }), TODAY)).toBe('emojiNotSingle');
    expect(validateWalletSheetDraft(walletDraft({ emoji: '💰 portefeuille' }), TODAY)).toBe(
      'emojiNotSingle',
    );
  });

  it('reuses the first-run amount parser: empty, negative and grouped input', () => {
    expect(validateWalletSheetDraft(walletDraft({ amountText: '' }), TODAY)).toBe('emptyAmount');
    expect(validateWalletSheetDraft(walletDraft({ amountText: '-50' }), TODAY)).toBe(
      'amount_negative',
    );
    // Grouped input with a plain space, a no-break space (U+00A0) or a
    // narrow no-break space (U+202F) all parse to 10000.
    expect(validateWalletSheetDraft(walletDraft({ amountText: '10 000' }), TODAY)).toBeUndefined();
    expect(validateWalletSheetDraft(walletDraft({ amountText: '10 000' }), TODAY)).toBeUndefined();
    expect(validateWalletSheetDraft(walletDraft({ amountText: '10 000' }), TODAY)).toBeUndefined();
    // Zero is a valid opening amount (§4.2).
    expect(validateWalletSheetDraft(walletDraft({ amountText: '0' }), TODAY)).toBeUndefined();
  });
});

describe('buildWalletSheetInput', () => {
  it('builds a trimmed repository input, parsing the grouped amount', () => {
    expect(buildWalletSheetInput(walletDraft({ name: '  Épargne  ', amountText: '10 000' }), TODAY)).toEqual({
      name: 'Épargne',
      emoji: '💰',
      openingAmount: 10000,
      openingDate: TODAY,
    });
  });

  it('returns undefined for an invalid draft, so nothing reaches the database', () => {
    expect(buildWalletSheetInput(walletDraft({ name: ' ' }), TODAY)).toBeUndefined();
    expect(buildWalletSheetInput(walletDraft({ emoji: '💰💰' }), TODAY)).toBeUndefined();
    expect(buildWalletSheetInput(walletDraft({ amountText: '' }), TODAY)).toBeUndefined();
    expect(
      buildWalletSheetInput(walletDraft({ openingDateText: '2027-01-01' }), TODAY),
    ).toBeUndefined();
  });
});

describe('validateCategorySheetDraft and buildCategorySheetInput', () => {
  it('accepts a complete draft and builds a trimmed input keeping the chosen type', () => {
    expect(validateCategorySheetDraft(categoryDraft())).toBeUndefined();
    expect(buildCategorySheetInput(categoryDraft({ name: ' Alimentation ', emoji: '🍞' }))).toEqual({
      type: 'expense',
      name: 'Alimentation',
      emoji: '🍞',
    });
    expect(buildCategorySheetInput(categoryDraft({ type: 'income' }))?.type).toBe('income');
  });

  it('rejects a blank name, an empty emoji field, or several emoji', () => {
    expect(validateCategorySheetDraft(categoryDraft({ name: ' ' }))).toBe('nameEmpty');
    expect(validateCategorySheetDraft(categoryDraft({ emoji: '' }))).toBe('emojiEmpty');
    expect(validateCategorySheetDraft(categoryDraft({ emoji: '🍞🍞' }))).toBe('emojiNotSingle');
    expect(buildCategorySheetInput(categoryDraft({ emoji: 'ab' }))).toBeUndefined();
  });
});

describe('rename / emoji edit validation', () => {
  it('rejects a blank name and accepts any non-blank name, trimmed by the builder', () => {
    expect(validateEditValue('name', '   ')).toBe('nameEmpty');
    expect(validateEditValue('name', 'Cash')).toBeUndefined();
    expect(buildEditValue('name', '  Cash  ')).toBe('Cash');
    expect(buildEditValue('name', ' ')).toBeUndefined();
  });

  it('applies the exactly-one-emoji rule to the emoji field', () => {
    expect(validateEditValue('emoji', '')).toBe('emojiEmpty');
    expect(validateEditValue('emoji', 'abc')).toBe('emojiNotSingle');
    expect(validateEditValue('emoji', '💰💰')).toBe('emojiNotSingle');
    expect(validateEditValue('emoji', '🏦')).toBeUndefined();
    expect(buildEditValue('emoji', ' 🏦 ')).toBe('🏦');
    expect(buildEditValue('emoji', '💰💰')).toBeUndefined();
  });
});

describe('archive balance warning (§4.15)', () => {
  it('warns only when the computed balance is non-zero', () => {
    expect(needsArchiveWarning(0)).toBe(false);
    expect(needsArchiveWarning(10000)).toBe(true);
    expect(needsArchiveWarning(-2500)).toBe(true);
  });

  it('formats the warning with the French FCFA amount', () => {
    const warning = archiveWalletWarning(10000);
    expect(warning).toContain('10\u00A0000 F');
    expect(warning).toContain(formatFcfa(10000));
    expect(warning).toBe(
      frenchStrings.manage.archiveWalletWarning.replace('{amount}', formatFcfa(10000)),
    );

    expect(archiveWalletWarning(-1500)).toContain('-1\u00A0500 F');
  });
});

describe('deletion refusal mapping (§4.12)', () => {
  it('maps each in-use repository error to its French refusal', () => {
    expect(deletionRefusalMessage(new WalletInUseError('w1'))).toBe(
      frenchStrings.manage.walletDeleteRefused,
    );
    expect(deletionRefusalMessage(new CategoryInUseError('c1'))).toBe(
      frenchStrings.manage.categoryDeleteRefused,
    );
  });

  it('returns null for any other error, so the screen shows its generic message', () => {
    expect(deletionRefusalMessage(new Error('database is locked'))).toBeNull();
    expect(deletionRefusalMessage('not an error')).toBeNull();
    expect(deletionRefusalMessage(undefined)).toBeNull();
  });
});

describe('manageMessage', () => {
  it('serves the sheet-specific codes from the manage block', () => {
    expect(manageMessage('nameEmpty')).toBe(frenchStrings.manage.nameEmpty);
    expect(manageMessage('emojiEmpty')).toBe(frenchStrings.manage.emojiEmpty);
    expect(manageMessage('emojiNotSingle')).toBe(frenchStrings.manage.emojiNotSingle);
  });

  it('falls back to the reused first-run and validation-error messages', () => {
    expect(manageMessage('date_in_future')).toBe(frenchStrings.validationErrors.date_in_future);
    expect(manageMessage('emptyAmount')).toBe(frenchStrings.firstRun.emptyAmount);
    expect(manageMessage('emptyDate')).toBe(frenchStrings.firstRun.emptyDate);
    expect(manageMessage('saveError')).toBe(frenchStrings.firstRun.saveError);
  });
});
