import type { ValidationErrorCode } from '../domain/validation';

export const frenchStrings = {
  appName: 'Sage',
  scaffoldMessage: 'Votre application mobile est prête à démarrer.',
  /**
   * User-facing French message for each machine-readable validation error
   * code (docs/domain-model.md §4). Validation logic stays language-free;
   * the `satisfies` check forces a message for every code at compile time.
   */
  validationErrors: {
    amount_not_positive: 'Le montant doit être supérieur à zéro.',
    amount_not_integer: 'Le montant doit être un nombre entier en FCFA.',
    amount_not_finite: 'Le montant saisi est invalide.',
    amount_unsafe_integer: 'Le montant est trop grand.',
    amount_negative: 'Le montant d’ouverture ne peut pas être négatif.',
    date_invalid: 'La date est invalide.',
    date_in_future: 'La date ne peut pas être postérieure à aujourd’hui.',
    movement_before_wallet_opening: 'La date est antérieure à la date d’ouverture du portefeuille.',
    wallet_not_found: 'Portefeuille introuvable.',
    wallet_archived: 'Ce portefeuille est archivé et ne peut plus recevoir de mouvements.',
    category_not_found: 'Catégorie introuvable.',
    category_archived: 'Cette catégorie est archivée et ne peut plus recevoir de mouvements.',
    category_kind_mismatch: 'Le type de catégorie ne correspond pas au type de mouvement.',
    transfer_same_wallet:
      'Le portefeuille source et le portefeuille de destination doivent être différents.',
  } satisfies Record<ValidationErrorCode, string>,
  /**
   * Labels, placeholders and actions of the income/expense entry form
   * (issue #11). One contiguous block; validation messages are not
   * duplicated here — the form reads `validationErrors` above.
   */
  formNewIncomeTitle: 'Nouveau revenu',
  formNewExpenseTitle: 'Nouvelle dépense',
  formAmountLabel: 'Montant',
  formAmountPlaceholder: '0',
  formWalletLabel: 'Portefeuille',
  formWalletEmpty: 'Aucun portefeuille disponible.',
  formCategoryLabel: 'Catégorie',
  formCategoryEmpty: 'Aucune catégorie disponible.',
  formDateLabel: 'Date',
  formDatePlaceholder: 'AAAA-MM-JJ',
  formSetToday: 'Aujourd’hui',
  formNoteLabel: 'Note (facultatif)',
  formNotePlaceholder: 'Ajouter une note…',
  formSubmitIncome: 'Enregistrer le revenu',
  formSubmitExpense: 'Enregistrer la dépense',
  formCancel: 'Annuler',
} as const;
