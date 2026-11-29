import { describe, expect, it } from "vitest";
import { localDateSchema, periodSchema } from "../dates/date.schemas";
import { amountMinorSchema } from "../money/money.schemas";
import type { RecurringPayment } from "../recurring/recurring.types";
import { insightText } from "./insight-text.helpers";

const amount = (value: number) => amountMinorSchema.parse(value);
const period = (from: string, to: string) => periodSchema.parse({ from, to });
const total = (amountMinor: number, count: number) => ({
  amountMinor: amount(amountMinor),
  count,
});
const paid = (month: number, amountMinor: number) => ({
  month: { year: 2026, month },
  amountMinor: amount(amountMinor),
  payments: [amount(amountMinor)],
});

const ENERGY: RecurringPayment = {
  label: "EMPRESA DE ENERGIA",
  referenceLast4: null,
  bankTexts: ["PAGO PSE EMPRESA DE ENERGIA"],
  categoryId: "utilities",
  channels: ["pse"],
  months: [paid(7, -16_230_000), paid(8, -17_000_000), paid(9, -18_200_000)],
  typicalAmountMinor: amount(-17_000_000),
  days: { first: 14, last: 16 },
  lastDate: localDateSchema.parse("2026-09-15"),
  trend: { kind: "rose", percent: 12 },
};

describe("insightText", () => {
  it("names a card's costs and, with interest, what avoids it (12.5a)", () => {
    expect(
      insightText({
        kind: "card_costs",
        costs: [
          { cost: "interest", total: total(-4_500_000, 1) },
          { cost: "late_interest", total: total(-120_000, 1) },
          { cost: "fee", total: total(-3_290_000, 1) },
        ],
      }),
    ).toEqual({
      title: "Intereses $45.000, mora $1.200 y cuota de manejo $32.900",
      note: "Pagar el total antes de la fecha límite evita los intereses.",
      needsAttention: true,
    });
    // Late interest alone is paid for paying late, too.
    expect(
      insightText({
        kind: "card_costs",
        costs: [{ cost: "late_interest", total: total(-120_000, 1) }],
      }),
    ).toEqual({
      title: "Mora $1.200",
      note: "Pagar el total antes de la fecha límite evita los intereses.",
      needsAttention: true,
    });
    expect(
      insightText({
        kind: "card_costs",
        costs: [{ cost: "conversion", total: total(-173_000, 2) }],
      }),
    ).toEqual({
      title: "Comisiones por cambio de moneda $1.730",
      note: "Es lo que cobró tu tarjeta aparte de tus compras.",
      needsAttention: false,
    });
  });

  it("asks for the statement of a card its payments reached (12.5a)", () => {
    expect(
      insightText({ kind: "card_payments_without_statement", count: 1 }),
    ).toEqual({
      title: "1 pago a una tarjeta cuyo extracto no tenemos",
      note: "Súbelo para ver en qué gastaste.",
      needsAttention: false,
    });
    expect(
      insightText({ kind: "card_payments_without_statement", count: 2 }).title,
    ).toBe("2 pagos a una tarjeta cuyo extracto no tenemos");
  });

  it("says when the 4x1000 was charged and to check the exemption", () => {
    expect(
      insightText({
        kind: "gmf_tax",
        total: total(-1_976_000, 9),
        days: period("2026-07-10", "2026-07-18"),
      }),
    ).toEqual({
      title: "Te cobraron 4x1000",
      note: "Del 10 al 18 de julio, en 9 cobros. Revisa si tu cuenta es exenta.",
      needsAttention: true,
    });
  });

  it("says a 4x1000 charged once", () => {
    expect(
      insightText({
        kind: "gmf_tax",
        total: total(-480_000, 1),
        days: period("2026-07-10", "2026-07-10"),
      }).note,
    ).toBe("El 10 de julio, en 1 cobro. Revisa si tu cuenta es exenta.");
  });

  it.each([
    { rate: 0.05037, text: "Un 0,05%" },
    { rate: 1.5, text: "Un 1,5%" },
    { rate: 0.004, text: "Menos del 0,01%" },
  ])("writes a yield of $rate% as $text", ({ rate, text }) => {
    expect(
      insightText({
        kind: "savings_yield",
        interestMinor: amount(132_000),
        averageBalanceMinor: amount(1_040_000_000),
        annualRatePercent: rate,
      }),
    ).toEqual({
      title: "Intereses de tu ahorro",
      note: `${text} efectivo anual sobre tu saldo promedio de $10,4M.`,
      needsAttention: false,
    });
  });

  it.each([
    { count: 17, title: "17 retiros de efectivo" },
    { count: 1, title: "1 retiro de efectivo" },
  ])("counts the cash withdrawn: $title", ({ count, title }) => {
    expect(
      insightText({ kind: "cash", total: total(-315_000_000, count) }),
    ).toEqual({
      title,
      note: "No sabemos en qué se usó.",
      needsAttention: false,
    });
  });

  it("asks to name the payments through gateways", () => {
    expect(
      insightText({ kind: "payment_gateways", total: total(-60_000_000, 6) }),
    ).toEqual({
      title: "6 pagos sin tienda identificada",
      note: "Pasaron por pasarelas de pago y el banco no dice dónde compraste: elige su categoría en Movimientos.",
      needsAttention: true,
    });
  });

  it("says since when a new fixed payment repeats, on its day or its days", () => {
    const gym: RecurringPayment = {
      ...ENERGY,
      label: "GIMNASIO FIT",
      bankTexts: ["COMPRA EN  GIMNASIO FIT"],
      categoryId: "entertainment",
      days: { first: 10, last: 10 },
    };
    const since = { year: 2026, month: 7 };

    expect(insightText({ kind: "new_recurring", payment: gym, since })).toEqual(
      {
        title: "Nuevo pago fijo: GIMNASIO FIT",
        note: "Se repite desde julio, el día 10.",
        needsAttention: false,
      },
    );
    expect(
      insightText({ kind: "new_recurring", payment: ENERGY, since }),
    ).toMatchObject({
      title: "Nuevo pago fijo: energía",
      note: "Se repite desde julio, entre el 14 y el 16.",
    });
  });

  // A fixed payment that rose 12%, from its first month to its last.
  const rose = (payment: RecurringPayment) =>
    insightText({
      kind: "recurring_rose",
      payment,
      percent: 12,
      from: paid(7, -16_230_000),
      to: paid(9, -18_200_000),
      riseMinor: amount(1_970_000),
    });

  it("says how much a fixed payment rose, from its first month to its last", () => {
    expect(rose(ENERGY)).toEqual({
      title: "Energía subió 12%",
      note: "De $162.300 en julio a $182.000 en septiembre. Revisa tu consumo o la tarifa.",
      needsAttention: true,
    });
  });

  const PLAN = "Revisa el precio de tu plan.";
  const USAGE = "Revisa tu consumo o la tarifa.";

  it.each([
    {
      what: "a phone plan",
      text: "PAGO PSE CLARO COLOMBIA",
      categoryId: "utilities",
      check: PLAN,
    },
    {
      what: "television",
      text: "COMPRA EN DIRECTV",
      categoryId: "utilities",
      check: PLAN,
    },
    {
      what: "a subscription",
      text: "COMPRA EN  NETFLIX.COM",
      categoryId: "subscriptions",
      check: PLAN,
    },
    {
      what: "water",
      text: "PAGO PSE Acueducto Municipa",
      categoryId: "utilities",
      check: USAGE,
    },
    {
      what: "a home service its words don't name",
      text: "PAGO PSE EPM",
      categoryId: "utilities",
      check: USAGE,
    },
    {
      what: "a loan",
      text: "PAGO PSE Financiera Andes S",
      categoryId: "loan_payment",
      check: "Revisa la tasa o los cargos de tu crédito.",
    },
    {
      what: "anything else",
      text: "COMPRA EN  GIMNASIO FIT",
      categoryId: "entertainment",
      check: "Revisa por qué subió.",
    },
  ] as const)(
    "says what to look at when $what rose",
    ({ text, categoryId, check }) => {
      expect(rose({ ...ENERGY, bankTexts: [text], categoryId }).note).toBe(
        `De $162.300 en julio a $182.000 en septiembre. ${check}`,
      );
    },
  );

  it("names a Nequi number by its channel", () => {
    const send: RecurringPayment = {
      ...ENERGY,
      label: "TRANSFERENCIAS A NEQUI",
      referenceLast4: "1270",
      channels: ["nequi"],
    };

    expect(
      insightText({
        kind: "new_recurring",
        payment: send,
        since: { year: 2026, month: 7 },
      }).title,
    ).toBe("Nuevo pago fijo: Nequi ••• 1270");
  });
});
