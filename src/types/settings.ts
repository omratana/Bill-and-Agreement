export interface PrestationConfig {
  id: string;
  name: string;
  priceUsd: number;
}

export interface ServiceConfig {
  id: string;
  name: string;
  exchangeRate?: number;
  prestations: PrestationConfig[];
}

export interface PaymentRestriction {
  id: string;
  triggerNames: string[];
  disabledPaymentTypes: string[];
  label: string;
}

export interface AppSettings {
  services: ServiceConfig[];
  googleScriptUrl?: string;
  settlementScriptUrl?: string;
  paymentRestrictions?: PaymentRestriction[];
  paymentTypes?: string[];
}
