import Link from "@/components/ui/link";
import { ANNUAL_PRICE, MONTHLY_PRICE, TRIAL_DAYS } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { signUpForPlan } from "@/lib/routes";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const features = [
  "Registro de séries por texto ou áudio no Telegram",
  "Meta de reps e carga para cada série",
  "Lembrete com o treino do dia 30 minutos antes",
  "Resumo ao final de cada treino e todo domingo",
  "Gráficos de carga, recordes e 1RM estimado",
  "Site com seus treinos e o histórico completo",
];

function CheckIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  );
}

type PlanProps = {
  plan: "monthly" | "annual";
  name: string;
  price: string;
  period: string;
  note: string;
  highlight?: boolean;
};

function Plan({ plan, name, price, period, note, highlight = false }: PlanProps) {
  const tone = highlight ? "bg-surface-dark text-white shadow-[0_20px_50px_rgba(0,0,0,0.28)]" : "bg-card text-foreground dark:border shadow-[0_8px_30px_rgba(0,0,0,0.06)]";
  const muted = highlight ? "text-white/80" : "text-muted-foreground";
  return (
    <article className={`relative flex flex-col rounded-card p-5 pt-6 sm:px-8 sm:pt-9 sm:pb-8 ${tone}`}>
      {highlight && (
        <span className="absolute -top-3.5 left-6 rounded-full bg-brand sm:left-8 px-3.5 py-1 text-[11px] font-semibold tracking-wide sm:text-[12px] text-white uppercase">
          Melhor valor
        </span>
      )}
      <h3 className="text-[17px] sm:text-[20px] font-bold">{name}</h3>
      <p className="mt-3 flex items-baseline sm:mt-5 gap-1.5">
        <span className="text-[34px] leading-none sm:text-[48px] font-semibold tracking-[-0.02em]">{price}</span>
        <span className={`text-[14px] sm:text-[16px] ${muted}`}>{period}</span>
      </p>
      <p className={`mt-2 min-h-6 text-[13px] sm:text-[14px] ${muted}`}>{note}</p>
      <ul className="mt-4 mb-5 flex flex-col gap-2.5 sm:mt-7 sm:mb-8 sm:gap-3.5">
        {features.map((feature) => (
          <li key={feature} className={`flex items-start gap-2.5 text-[13px] leading-5 sm:gap-3 sm:text-[15px] ${highlight ? "text-white" : "text-strong"}`}>
            <CheckIcon className={`mt-0.5 size-4 shrink-0 sm:size-5 ${highlight ? "text-[#4ade80]" : "text-[#16a34a] dark:text-success"}`} />
            {feature}
          </li>
        ))}
      </ul>
      <Button size="lg" variant={highlight ? "inverse" : "default"} asChild className="mt-auto">
        <Link href={signUpForPlan(plan)}>Começar teste grátis</Link>
      </Button>
    </article>
  );
}

export function Pricing() {
  const perMonth = ANNUAL_PRICE / 12;
  const savings = MONTHLY_PRICE * 12 - ANNUAL_PRICE;
  return (
    <section id="precos" className="scroll-mt-20 bg-[linear-gradient(180deg,#f0f8fe,#f5fafa)] px-5 py-14 sm:px-6 sm:py-20 dark:bg-background dark:bg-none lg:pt-[134px] lg:pb-[100px]">
      <h2 className="text-center text-[26px] leading-tight font-medium sm:text-[44px] lg:text-[48px]">
        Dois planos, os mesmos recursos
      </h2>
      <p className="mt-2 text-center text-[15px] sm:text-[18px] text-[#333] dark:text-muted-foreground">
        Teste por {TRIAL_DAYS} dias e só pague se continuar.
      </p>
      <div className="mx-auto mt-8 grid sm:mt-12 max-w-[880px] lg:mt-[72px] gap-8 md:grid-cols-2">
        <Plan plan="monthly" name="Mensal" price={brl(MONTHLY_PRICE)} period="/ mês" note="Sem fidelidade. Cancele quando quiser." />
        <Plan
          plan="annual"
          name="Anual"
          price={brl(ANNUAL_PRICE)}
          period="/ ano"
          note={`Equivale a ${brl(perMonth)} por mês. Economize ${brl(savings)}.`}
          highlight
        />
      </div>
      <p className="mt-6 text-center text-[12px] sm:mt-8 sm:text-[14px] text-muted-foreground">
        O teste grátis dura {TRIAL_DAYS} dias, em qualquer plano, e vale para a primeira assinatura da conta. O cartão é
        cadastrado no início e a cobrança só acontece no fim do teste.
      </p>
    </section>
  );
}
