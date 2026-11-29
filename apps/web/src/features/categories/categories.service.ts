import "server-only";
import { summarizeMovements } from "@xtrakto/core";
import {
  countPaymentsWithoutCard,
  findUserId,
  listPaidCards,
  listSummaryMovements,
  listUserCategoryRules,
  withUserContext,
} from "@xtrakto/db";
import type { PagePeriodRequest } from "@/components/period-controls/period-controls.types";
import { locatePagePeriod } from "@/components/period-controls/period-location.service";
import { getDb } from "@/lib/db";
import { isCard } from "@/utils/account-label.helpers";
import { pageDays } from "@/utils/card-cycles.helpers";
import type { AccountCategories } from "./categories.types";

/**
 * The signed-in user's categories, in the account and period the URL asks,
 * a year too (10.2b), or the latest: the period's movements that count and what they add up to
 * (`summarizeMovements`), the user's own rules, and on a savings account the
 * cards its payments reached (12.3e) and how many met none (12.5a). `null`
 * until a movement counts; reading never creates the user's row. The Clerk
 * id must come from the session.
 */
export const getCategories = async (
  clerkUserId: string,
  request: PagePeriodRequest,
): Promise<AccountCategories | null> => {
  const db = getDb();
  const userId = await findUserId(db, clerkUserId);
  if (!userId) return null;
  return withUserContext(db, userId, async (ctx) => {
    const located = await locatePagePeriod(ctx, request);
    if (!located) return null;
    const days = pageDays(located.period, located.cycles);
    const movements = await listSummaryMovements(ctx, {
      accountId: located.account.id,
      period: days,
    });
    return {
      ...located,
      movements,
      summary: summarizeMovements(movements),
      rules: await listUserCategoryRules(ctx),
      ...(isCard(located.account)
        ? { paidCards: [], paymentsWithoutCard: 0 }
        : {
            paidCards: await listPaidCards(ctx, {
              accountId: located.account.id,
              period: days,
            }),
            paymentsWithoutCard: await countPaymentsWithoutCard(ctx, {
              accountId: located.account.id,
              period: days,
            }),
          }),
    };
  });
};
