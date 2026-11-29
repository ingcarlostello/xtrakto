import {
  cardCostsInsight,
  type CategoryId,
  type CategoryTotal,
  cashInsight,
  gatewaysInsight,
  gmfTaxInsight,
  type InsightText,
  insightText,
  isWithinPeriod,
  monthPeriod,
  type Period,
  type RecurringPayment,
} from "@xtrakto/core";
import type { PeriodMovement } from "@xtrakto/db";
import { channelWords, usedChannels } from "@/utils/channel-text.helpers";
import { countText } from "@/utils/count-text.utils";
import { joined } from "@/utils/list-text.utils";
import { boxAmount } from "@/utils/money-text.utils";
import { isCard } from "@/utils/account-label.helpers";
import { pageDays } from "@/utils/card-cycles.helpers";
import { categoryLabel } from "@/utils/category-label.helpers";
import { percentOf } from "@/utils/percent.utils";
import { SUMMARY_COPY } from "./summary.constants";
import type { AccountSummary, SpendingTile } from "./summary.types";

const COPY = SUMMARY_COPY.where;
// Two rows of two (v8-01): the categories that weigh most, and the bank's
// costs when it charged the 4x1000.
const TILES = 4;
const BANK_COSTS: CategoryId = "taxes_and_fees";

// The money out that doesn't say what it paid, by its category.
const NO_DETAIL: ReadonlyMap<CategoryId, typeof cashInsight> = new Map([
  ["cash_withdrawal", cashInsight],
  ["payment_gateways", gatewaysInsight],
]);

// "19% de tu gasto real.", or "Menos del 1% …" for a sliver of it.
const shareText = (part: number, whole: number): string => {
  const percent = percentOf(part, whole);
  return percent === 0
    ? `${COPY.lessThan} 1% ${COPY.ofSpending}`
    : `${percent}% ${COPY.ofSpending}`;
};

// The fixed payments of a category paid in some days.
const paidIn = (
  payments: readonly RecurringPayment[],
  { categoryId, days }: { categoryId: CategoryId; days: Period },
): RecurringPayment[] =>
  payments.filter(
    (payment) =>
      payment.categoryId === categoryId &&
      payment.months.some(({ month }) =>
        isWithinPeriod(monthPeriod(month).from, days),
      ),
  );

// "1 cuota, entre el 1 y el 4 de cada mes.": the fixed payments, and the
// days of the month they go out on.
const fixedText = (
  payments: readonly RecurringPayment[],
): string | undefined => {
  const [one] = payments;
  if (one === undefined) return undefined;
  const first = Math.min(...payments.map(({ days }) => days.first));
  const last = Math.max(...payments.map(({ days }) => days.last));
  const noun =
    one.categoryId === "loan_payment" ? COPY.installments : COPY.fixed;
  const days =
    first === last
      ? `${COPY.onDay} ${first}`
      : `${COPY.between} ${first} ${COPY.andThe} ${last}`;
  return `${countText(payments.length, noun)}, ${days} ${COPY.eachMonth}.`;
};

// "58 pagos por Nequi, QR y transferencia.": how many went out, and the
// channels they took, the most used first.
const paymentsText = (
  { categoryId, count }: CategoryTotal,
  movements: readonly PeriodMovement[],
): string => {
  const channels = usedChannels(
    movements
      .filter((m) => m.categoryId === categoryId && m.amountMinor < 0)
      .map(({ descriptionRaw }) => descriptionRaw),
  );
  const by =
    channels.length > 0 ? ` ${COPY.by} ${joined(channelWords(channels))}` : "";
  return `${countText(count, COPY.payments)}${by}.`;
};

// What a card's costs were, in their insight's words (12.5a); none for any
// other account.
const cardCostsOf = ({
  account,
  movements,
}: AccountSummary): InsightText | undefined => {
  if (!isCard(account)) return undefined;
  const insight = cardCostsInsight(movements);
  return insight && insightText(insight);
};

// What a category's tile says in its insight's words: what the bank's text
// doesn't say, the cash withdrawn or what a gateway paid; or, on a card,
// what each of its costs was (12.5a).
const insightOf = (
  categoryId: CategoryId,
  summary: AccountSummary,
): InsightText | undefined => {
  if (categoryId === BANK_COSTS) return cardCostsOf(summary);
  const insight = NO_DETAIL.get(categoryId)?.(summary.movements);
  return insight && insightText(insight);
};

// A category's share of the real spending, and what we know of it: its
// insight's words, its fixed payments, or its payments and channels.
const categoryTile = (
  row: CategoryTotal,
  accountSummary: AccountSummary,
): SpendingTile => {
  const { movements, summary, fixedPayments, period, cycles } = accountSummary;
  const noDetail = insightOf(row.categoryId, accountSummary);
  const fixed = paidIn(fixedPayments, {
    categoryId: row.categoryId,
    days: pageDays(period, cycles),
  });
  const fact = noDetail
    ? `${noDetail.title}. ${noDetail.note}`
    : (fixedText(fixed) ?? paymentsText(row, movements));
  const label = categoryLabel(row.categoryId);
  return {
    categoryId: row.categoryId,
    title: noDetail?.needsAttention ? `${label} · ${COPY.check}` : label,
    amount: boxAmount(row.amountMinor),
    note: `${shareText(row.amountMinor, summary.kinds.spending.amountMinor)} ${fact}`,
    needsAttention: noDetail?.needsAttention ?? false,
  };
};

// "Costos del banco · revisar", when the bank charged the 4x1000, in its
// insight's words: "Te cobraron 4x1000 del 10 al 18 de julio, en 9 cobros.
// Revisa si tu cuenta es exenta."
const bankCostsTile = ({
  movements,
  summary,
}: AccountSummary): SpendingTile | undefined => {
  const row = summary.spendingByCategory.find(
    ({ categoryId }) => categoryId === BANK_COSTS,
  );
  const gmfTax = gmfTaxInsight(movements);
  if (row === undefined || gmfTax === undefined) return undefined;
  const { title, note } = insightText(gmfTax);
  return {
    categoryId: BANK_COSTS,
    title: `${categoryLabel(BANK_COSTS)} · ${COPY.check}`,
    amount: boxAmount(row.amountMinor),
    note: `${title} ${note.charAt(0).toLowerCase()}${note.slice(1)}`,
    needsAttention: true,
  };
};

// A card's costs to check (12.5a): its tile, however small, when it charged
// interest or late interest.
const cardCostsTile = (summary: AccountSummary): SpendingTile | undefined => {
  const row = summary.summary.spendingByCategory.find(
    ({ categoryId }) => categoryId === BANK_COSTS,
  );
  return row && cardCostsOf(summary)?.needsAttention
    ? categoryTile(row, summary)
    : undefined;
};

/**
 * "Dónde se fue más" (docs/ui/v8-01): the categories that weigh most in
 * real spending, each with its share and what we know of it, and the bank's
 * costs to check: the 4x1000 a savings account was charged, or a card's
 * interest (12.5a). Four at most; none without real spending.
 */
export const spendingTiles = (
  summary: AccountSummary,
): readonly SpendingTile[] => {
  const bankCosts = isCard(summary.account)
    ? cardCostsTile(summary)
    : bankCostsTile(summary);
  const categories = summary.summary.spendingByCategory
    .filter(
      ({ categoryId }) => bankCosts === undefined || categoryId !== BANK_COSTS,
    )
    .slice(0, bankCosts === undefined ? TILES : TILES - 1)
    .map((row) => categoryTile(row, summary));
  return bankCosts === undefined ? categories : [...categories, bankCosts];
};
