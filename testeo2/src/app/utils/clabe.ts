// src/app/utils/clabe.ts
export type ClabeParts = {
  raw: string;
  bankCode: string;   // BBB
  plaza: string;      // PPP
  account: string;    // 11 dígitos
  checkDigit: string; // C
  formatted: string;
  valid: boolean;
  error?: string;
};

export function computeClabeCheckDigit(clabe17: string): number {
  const weights = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const d = Number(clabe17[i]);
    sum += d * weights[i % 3];
  }
  const mod = sum % 10;
  return (10 - mod) % 10;
}

export function parseAndValidateClabe(raw: string): ClabeParts {
  const clean = (raw || '').replace(/\D+/g, '');
  if (clean.length !== 18) {
    return { raw: clean, bankCode:'', plaza:'', account:'', checkDigit:'', formatted: clean, valid: false, error: 'CLABE debe tener 18 dígitos' };
  }
  const bankCode   = clean.slice(0,3);
  const plaza      = clean.slice(3,6);
  const account    = clean.slice(6,17);
  const checkDigit = clean.slice(17,18);
  const expected   = computeClabeCheckDigit(clean.slice(0,17));
  const valid      = Number(checkDigit) === expected;
  const formatted  = `${bankCode} ${plaza} ${account} ${checkDigit}`;
  return { raw: clean, bankCode, plaza, account, checkDigit, formatted, valid, error: valid ? undefined : `Dígito verificador inválido (esperado ${expected})` };
}

