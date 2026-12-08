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

/**
 * Assinaturas previstas: as cobranças de assinaturas ativas, de hoje em diante, que ainda não
 * foram lançadas no extrato. Servem só para mostrar (marcadas como previstas); nada é gravado.
 * Gera as cobranças do mês pedido e dos dois anteriores, porque no cartão uma cobrança pode
 * cair na fatura de um mês seguinte; quem chama filtra pelo mês da compra ou da fatura.
 */
export function projectedSubscriptionCharges<T extends { type: string; description: string; date: string }>(
  subscriptions: Array<{
    id: string;
    serviceName: string;
    monthlyPrice: number;
    nextMonthlyPrice?: number;
    nextPriceFrom?: string;
    paymentCard: string;
    renewalDay: number;
    active: boolean;
    status?: string;
  }>,
  transactions: T[],
  year: number,
  month: number, // 1..12
  todayIso: string,
  toInvoice: (purchaseIso: string, paymentMethod: string) => Record<string, unknown>
) {
  const out: Array<Record<string, unknown>> = [];
  const monthStartToday = `${todayIso.slice(0, 7)}-01`;
  for (const sub of subscriptions) {
    if (!(sub.active || sub.status === 'ativa') || !(sub.monthlyPrice > 0)) continue;
    for (let back = 2; back >= 0; back--) {
      const first = new Date(year, month - 1 - back, 1);
      const y = first.getFullYear();
      const m = first.getMonth() + 1;
      const monthKey = `${y}-${String(m).padStart(2, '0')}`;
      const lastDay = new Date(y, m, 0).getDate();
      const day = Math.min(Math.max(Math.floor(sub.renewalDay || 1), 1), lastDay);
      const iso = `${monthKey}-${String(day).padStart(2, '0')}`;
      if (iso < monthStartToday) continue; // meses passados: só o que foi lançado
      const alreadyPosted = transactions.some(
        (tx) => tx.type === 'expense' && (tx.date || '').startsWith(monthKey) && transactionMatchesSubscription(tx.description, sub.serviceName)
      );
      if (alreadyPosted) continue;
      const paymentMethod = sub.paymentCard || 'PIX';
      out.push({
        id: `prevista-${sub.id}-${monthKey}`,
        date: iso,
        description: sub.serviceName,
        category: 'Assinaturas',
        amount: subscriptionPriceForMonth(sub, monthKey),
        type: 'expense',
        paymentMethod,
        account: '',
        sourceSheet: 'Assinaturas',
        status: 'pendente',
        isProjectedSubscription: true,
        ...toInvoice(iso, paymentMethod),
      });
    }
  }
  return out;
}

/**
 * Desde quando a assinatura existe (AAAA-MM-DD): o primeiro pagamento dela no extrato ou,
 * se for mais cedo, o dia em que foi cadastrada. Antes disso ela não entra nas previsões.
 */
export function subscriptionStartIso(
  sub: { serviceName: string; createdAt?: string },
  transactions: Array<{ type: string; description: string; date: string }>
): string | null {
  let start: string | null = sub.createdAt || null;
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.date || !/^\d{4}-\d{2}-\d{2}/.test(tx.date)) continue;
    if (!transactionMatchesSubscription(tx.description || '', sub.serviceName)) continue;
    const iso = tx.date.slice(0, 10);
    if (!start || iso < start) start = iso;
  }
  return start;
}
