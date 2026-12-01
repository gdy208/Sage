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
  /**
   * First-run wallet setup (issue #10): one French message for every state
   * the application boot and the first-run screen render. Kept as a single
   * contiguous block. `FirstRunTextCode` in `src/screens/firstRunLogic.ts`
   * indexes these keys, so a missing message fails the type check.
   */
  firstRun: {
    title: 'Bienvenue sur Sage',
    subtitle: 'Créez vos portefeuilles pour commencer à suivre vos finances.',
    loading: 'Ouverture de la base de données…',
    databaseError: 'Impossible d’ouvrir la base de données locale. Redémarrez l’application.',
    saveError: 'Enregistrement impossible. Réessayez.',
    nameLabel: 'Nom du portefeuille',
    namePlaceholder: 'Ex. Portefeuille principal',
    emojiLabel: 'Emblème',
    emojiPlaceholder: 'Ex. 💰',
    openingAmountLabel: 'Solde de départ (FCFA)',
    openingAmountPlaceholder: 'Ex. 25000',
    addRow: 'Ajouter un portefeuille',
    removeRow: 'Retirer',
    submit: 'Commencer',
    emptyList: 'Aucun portefeuille pour l’instant. Ajoutez-en au moins un pour continuer.',
    noWallets: 'Ajoutez au moins un portefeuille pour continuer.',
    emptyName: 'Saisissez un nom de portefeuille.',
    emptyEmoji: 'Choisissez un emblème (emoji) pour ce portefeuille.',
    emptyAmount: 'Saisissez un solde de départ, même 0.',
    emptyDate: 'Saisissez la date d’ouverture (AAAA-MM-JJ).',
    nameSuggestionsLabel: 'Suggestions de nom',
    openingDateLabel: 'Date d’ouverture',
    openingDatePlaceholder: 'AAAA-MM-JJ',
  },
  /**
   * Default category names seeded on first launch (issue #37). One
   * contiguous block, added after the existing blocks. The seeding code in
   * `src/db/seedDefaultCategories.ts` maps these stable keys to category
   * rows; French never appears in SQL or seed logic. `Divers` exists in
   * both kinds, so names are deliberately not unique across kinds.
   */
  defaultCategories: {
    expense: {
      food: 'Alimentation',
      transport: 'Transport',
      housing: 'Logement',
      fees: 'Frais',
      misc: 'Divers',
    },
    income: {
      salary: 'Salaire',
      freelance: 'Freelance',
      reimbursement: 'Remboursement',
      misc: 'Divers',
    },
  },
  /**
   * Wallet and category management (issue #12): one contiguous block covering
   * the `ManageScreen`, the creation bottom sheets and their validation
   * messages. `ManageIssueCode` in `src/screens/manageLogic.ts` indexes
   * `nameEmpty`/`emojiEmpty`/`emojiNotSingle`, so a missing message fails the
   * type check; amount and date codes fall back to `firstRun` and
   * `validationErrors` instead of duplicating them. `{amount}` in
   * `archiveWalletWarning` is replaced with `formatFcfa(balance)`.
   */
  manage: {
    title: 'Gérer',
    walletsSection: 'Portefeuilles',
    categoriesSection: 'Catégories',
    statusActive: 'Actif',
    statusArchived: 'Archivé',
    emptyWallets: 'Aucun portefeuille.',
    emptyCategories: 'Aucune catégorie.',
    typeLabel: 'Type',
    typeIncome: 'Revenu',
    typeExpense: 'Dépense',
    nameLabel: 'Nom',
    create: 'Créer',
    createWallet: 'Nouveau portefeuille',
    createCategory: 'Nouvelle catégorie',
    rename: 'Renommer',
    changeEmoji: 'Emblème',
    archive: 'Archiver',
    restore: 'Restaurer',
    delete: 'Supprimer',
    save: 'Enregistrer',
    close: 'Fermer',
    nameEmpty: 'Saisissez un nom.',
    emojiEmpty: 'Choisissez un emblème (emoji).',
    emojiNotSingle: 'Choisissez exactement un emblème (emoji).',
    archiveWalletTitle: 'Archiver ce portefeuille ?',
    archiveWalletWarning: 'Son solde est de {amount}. L’archivage ne modifie pas le solde.',
    deleteWalletTitle: 'Supprimer ce portefeuille ?',
    deleteCategoryTitle: 'Supprimer cette catégorie ?',
    deleteConfirm: 'Cette action est définitive.',
    deleteRefusedTitle: 'Suppression impossible',
    walletDeleteRefused:
      'Ce portefeuille est utilisé par des mouvements. Archivez-le plutôt que de le supprimer.',
    categoryDeleteRefused:
      'Cette catégorie est utilisée par des mouvements. Archivez-la plutôt que de la supprimer.',
    errorTitle: 'Opération impossible',
    actionError: 'L’opération a échoué. Réessayez.',
    loadError: 'Impossible de charger les données.',
  },
  /**
   * Home movement list (issue #13): one contiguous block for the list
   * screen — boot states, French movement type labels and the transfer
   * route arrow. Day headers come from `formatFrenchDate`, not from these
   * keys; `scaffoldMessage` above stays because `scaffold.test` asserts it.
   */
  homeLoading: 'Chargement des mouvements…',
  homeLoadError: 'Impossible de charger les mouvements. Réessayez.',
  homeEmpty: 'Aucun mouvement…',
  homeTypeIncome: 'Revenu',
  homeTypeExpense: 'Dépense',
  homeTypeTransfer: 'Transfert',
  homeTransferArrow: '→',
  /**
   * Monthly totals and balance summary (issue #15): one contiguous block at
   * the end of the file — month switcher labels, the three total rows, the
   * French empty state and the boot states. `balanceLabel` is deliberately
   * « Solde du mois » (revenus − dépenses of the selected month, §6) and
   * never « Solde du portefeuille », so the monthly figure cannot be
   * confused with a computed wallet balance (issue #16); the exact wording
   * is asserted in `__tests__/monthly-summary-logic.test.ts`.
   */
  summary: {
    title: 'Résumé',
    close: 'Fermer',
    previousMonth: 'Mois précédent',
    nextMonth: 'Mois suivant',
    incomeLabel: 'Revenus',
    expenseLabel: 'Dépenses',
    balanceLabel: 'Solde du mois',
    empty: 'Aucun mouvement pour ce mois.',
    loading: 'Chargement des mouvements…',
    loadError: 'Impossible de charger les mouvements. Réessayez.',
  },
  /**
   * Movement editing and deletion (issue #14): one contiguous `edit` block
   * appended at the end of the strings object. The edit sheet reuses the
   * `form*` labels, the `homeType*` type labels and the `validationErrors`
   * messages instead of duplicating them; `{name}` in `keptArchivedRef` is
   * replaced with the archived item's name.
   */
  edit: {
    titleIncome: 'Modifier le revenu',
    titleExpense: 'Modifier la dépense',
    titleTransfer: 'Modifier le transfert',
    sourceWalletLabel: 'Portefeuille source',
    destinationWalletLabel: 'Portefeuille de destination',
    keptArchivedRef: 'Valeur archivée conservée : {name}',
    deleteAction: 'Supprimer',
    deleteTitle: 'Supprimer ce mouvement ?',
    deleteMessage:
      'Le mouvement sera supprimé définitivement. Cette action est irréversible et ne peut pas être annulée.',
  },
} as const;
