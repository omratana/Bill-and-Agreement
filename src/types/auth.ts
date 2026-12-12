export interface User {
  id: string;
  name: string;
  role: 'Administrator' | 'Editor' | 'Cashier';
  username: string;
  password?: string;
  isPremium?: boolean;
  permissions?: {
    canEdit?: boolean;
    canDelete?: boolean;
    canSettle?: boolean;
    canEditExchangeRate?: boolean;
    canAccessLayout?: boolean;
    canAccessUsers?: boolean;
    canAccessSettings?: boolean;
    canAccessReporting?: boolean;
    canAccessRawAudit?: boolean;
  };
}
