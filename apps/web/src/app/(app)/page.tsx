import { Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state/EmptyState";
import { PAGE_COPY } from "@/components/empty-state/empty-states.constants";
import { UploadStatementLink } from "@/components/empty-state/UploadStatementLink";
import { KindLegend } from "@/components/kind-legend/KindLegend";
import { PageHeader } from "@/components/layout/PageHeader";
import { PeriodControls } from "@/components/period-controls/PeriodControls";
import { Button } from "@/components/ui/button";
import { ExampleBanner } from "@/features/example/components/ExampleBanner";
import { ExploreExampleButton } from "@/features/example/components/ExploreExampleButton";
import { EXAMPLE_COPY } from "@/features/example/example.constants";
import { todayInBogota } from "@/features/recurring/recurring-calendar.service";
import { PendingReviewBanner } from "@/features/review/components/PendingReviewBanner";
import { AccountCard } from "@/features/summary/components/AccountCard";
import { DayByDayChart } from "@/features/summary/components/DayByDayChart";
import { GlanceSection } from "@/features/summary/components/GlanceSection";
import { InstallmentsLeft } from "@/features/summary/components/InstallmentsLeft";
import { MissingMonths } from "@/features/summary/components/MissingMonths";
import { SummaryViewed } from "@/features/summary/components/SummaryViewed";
import { TranslatedStatement } from "@/features/summary/components/TranslatedStatement";
import { WhereItWent } from "@/features/summary/components/WhereItWent";
import { YourCard } from "@/features/summary/components/YourCard";
import { SUMMARY_COPY } from "@/features/summary/summary.constants";
import { summarySearchSchema } from "@/features/summary/summary.schemas";
import { getSummary } from "@/features/summary/summary.service";
import { summaryTitle } from "@/features/summary/your-card.helpers";
import { UnreconciledEmpty } from "@/features/transactions/components/Unreconciled";
import { findUnreconciledStatement } from "@/features/transactions/transaction.service";
import { HowItWorks } from "@/features/upload/components/HowItWorks";
import { requireViewer } from "@/lib/example-mode";
import { isCard } from "@/utils/account-label.helpers";
import { summaryHref } from "@/utils/transactions-url.helpers";

const COPY = PAGE_COPY.summary;

export const metadata: Metadata = { title: COPY.title };

// Before any movement counts (docs/ui/v8-12): what uploading brings, or the
// example, and the bank's download paths beside it; or the way to a
// statement that doesn't reconcile, when nothing else counts.
async function NoSummary({ clerkUserId }: { clerkUserId: string }) {
  const unreconciled = await findUnreconciledStatement(clerkUserId);
  return (
    <>
      <PageHeader
        title={COPY.title}
        subtitle={unreconciled ? undefined : COPY.subtitle}
      />
      <div className="flex flex-wrap items-start gap-5.5">
        <div className="flex min-w-0 flex-[2_1_600px] flex-col">
          {unreconciled ? (
            <UnreconciledEmpty statement={unreconciled} />
          ) : (
            <EmptyState
              title={COPY.emptyTitle}
              description={COPY.emptyDescription}
              action={
                <div className="flex flex-col gap-3 sm:flex-row">
                  <UploadStatementLink />
                  <ExploreExampleButton
                    label={EXAMPLE_COPY.open.summary}
                    variant="secondary"
                  />
                </div>
              }
            />
          )}
        </div>
        <div className="flex min-w-0 flex-[1_1_340px] flex-col">
          <HowItWorks />
        </div>
      </div>
    </>
  );
}

// "Subir extracto" after the months, the whole width on phones.
function UploadAction() {
  return (
    <Button
      nativeButton={false}
      render={<Link href="/upload" />}
      className="w-full sm:w-auto"
    >
      <Upload aria-hidden strokeWidth={2.2} />
      {SUMMARY_COPY.upload}
    </Button>
  );
}

// docs/ui/v8-01: an account's quarter, or one of its months, at a glance
// beside the account's card, over its balance and real spending day by day
// beside where it went, then its statement translated, under the color
// legend and the period controls, with the review banner while groups wait
// and the months the account misses (10.2d), which the example never does.
// A card's summary has "Tu tarjeta" in the account's card's place (12.3c),
// and "Cuotas que te faltan" beside its translated statement (12.3d).
// The account, the period and the translated lines live in the URL; the
// example's, while the browser explores it (7.8).
export default async function SummaryPage({ searchParams }: PageProps<"/">) {
  const { clerkUserId, isExample } = await requireViewer();
  const { account, period, lines } = summarySearchSchema.parse(
    await searchParams,
  );
  const summary = await getSummary(clerkUserId, {
    ...(account === undefined ? {} : { accountId: account }),
    ...(period === undefined ? {} : { period }),
  });
  if (!summary) return <NoSummary clerkUserId={clerkUserId} />;
  return (
    <>
      {isExample && <ExampleBanner />}
      <PageHeader title={summaryTitle(summary.account)} />
      <KindLegend />
      <PeriodControls
        choices={summary}
        hrefOf={summaryHref}
        action={<UploadAction />}
      />
      <PendingReviewBanner clerkUserId={clerkUserId} />
      {!isExample && <MissingMonths summary={summary} />}
      <div className="grid w-full items-start gap-5.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <GlanceSection summary={summary} />
        {isCard(summary.account) ? (
          <YourCard summary={summary} today={todayInBogota()} />
        ) : (
          <AccountCard summary={summary} />
        )}
        <DayByDayChart summary={summary} />
        <WhereItWent summary={summary} />
        <TranslatedStatement summary={summary} filter={lines} />
        <InstallmentsLeft summary={summary} />
      </div>
      {!isExample && <SummaryViewed />}
    </>
  );
}
