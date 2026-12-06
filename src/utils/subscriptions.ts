export function getSubscriptionPaymentKey(serviceName: string, month: string): string {
  const normalizedName = (serviceName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return `${normalizedName}::${month.toLowerCase().trim()}`;
}

export function getCardInvoicePaymentKey(cardName: string, month: string): string {
  const normalizedName = (cardName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return `${normalizedName}::${month.toLowerCase().trim()}`;
}

const plainWords = (value: string) =>
  (value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

// Palavras que não identificam o serviço ("Claude AI", "Netflix Premium", "Spotify Plano Família"...)
const GENERIC_WORDS = new Set(['ai', 'ia', 'app', 'plus', 'pro', 'premium', 'plano', 'assinatura', 'mensal', 'anual', 'familia', 'basico', 'de', 'do', 'da']);

/**
 * Diz se um lançamento do extrato é o pagamento de uma assinatura. Compara palavra por palavra,
 * ignorando acentos, sinais e palavras genéricas: "assinatura do Claude" conta como "Claude AI",
 * "assinatura Meli+" como "Meli+". Assim a assinatura não é somada de novo no mês.
 */
export function transactionMatchesSubscription(description: string, serviceName: string): boolean {
  const nameWords = plainWords(serviceName);
  const key = nameWords.filter((w) => !GENERIC_WORDS.has(w));
  const required = key.length ? key : nameWords;
  if (!required.length) return false;
  const descWords = new Set(plainWords(description));
  return required.every((w) => descWords.has(w));
}

/** Valor da assinatura num mês (AAAA-MM): troca para o novo valor a partir do mês de nextPriceFrom. */
export function subscriptionPriceForMonth(
  sub: { monthlyPrice: number; nextMonthlyPrice?: number; nextPriceFrom?: string },
  monthKey: string
): number {
  if (sub.nextMonthlyPrice && sub.nextPriceFrom && monthKey >= sub.nextPriceFrom.slice(0, 7)) return sub.nextMonthlyPrice;
  return sub.monthlyPrice;
}
