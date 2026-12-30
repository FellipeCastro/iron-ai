"use client";

import Image from "next/image";
import { useRef, useState } from "react";

const features = [
  {
    title: "Registre séries só mandando mensagem",
    description:
      "Escreva “supino reto 10 reps com 10kg” e o Iron AI entende exercício, carga e repetições. Errou? Mande a correção e tudo é recalculado.",
    image: "/assets/image-01.png",
    alt: "Conversa no Telegram em que o Iron AI registra uma série de supino reto",
  },
  {
    title: "Seu treino do dia, no horário certo",
    description:
      "Lembretes no seu fuso e nos seus dias de treino, com o plano do dia já montado: exercícios, séries, faixa de reps e a carga de hoje.",
    image: "/assets/image-02.png",
    alt: "Plano de treino do dia enviado pelo Iron AI com exercícios, séries, reps e carga",
  },
  {
    title: "Resumo ao fim do treino e relatórios sob demanda",
    description:
      "Ao terminar, você recebe o resumo da sessão. Quando quiser, peça um relatório por exercício ou grupo muscular.",
    image: "/assets/image-03.png",
    alt: "Resumo da sessão de treino enviado pelo Iron AI ao terminar o treino",
  },
  {
    title: "Gráficos de evolução e recordes",
    description:
      "Acompanhe carga, 1RM estimado e calorias gastas em cada exercício. Seus PRs ficam registrados no chat e no painel web.",
    image: "/assets/image-04.png",
    alt: "Gráfico de evolução de carga e 1RM estimado no supino reto enviado pelo Iron AI",
  },
];

export function FeatureShowcase() {
  const [active, setActive] = useState(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  function goTo(i: number) {
    setActive(i);
    const el = scrollerRef.current;
    if (el && el.offsetParent !== null) {
      el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
    }
  }

  function handleScroll() {
    const el = scrollerRef.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== active) setActive(i);
  }

  return (
    <div className="mx-auto grid max-w-[1228px] items-start gap-4 px-5 sm:px-6 lg:grid-cols-[1fr_572px] lg:gap-12 xl:gap-[100px]">
      <div className="flex min-w-0 flex-col items-center xl:pl-[60px]">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex w-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden"
        >
          {features.map((feature) => (
            <div key={feature.image} className="flex w-full shrink-0 snap-center justify-center">
              <div className="relative aspect-[9/16] w-full max-w-[340px]">
              <Image
                src={feature.image}
                alt={feature.alt}
                fill
                sizes="340px"
                className="object-contain"
              />
              </div>
            </div>
          ))}
        </div>
        <div className="relative -my-[3px] hidden h-[718px] w-full max-w-[404px] lg:block">
          {features.map((feature, i) => (
            <Image
              key={feature.image}
              src={feature.image}
              alt={feature.alt}
              fill
              sizes="404px"
              className={`object-contain transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </div>
        <div className="flex lg:mt-[10px]">
          {features.map((feature, i) => (
            <button
              key={feature.title}
              type="button"
              aria-label={feature.title}
              onClick={() => goTo(i)}
              aria-current={i === active}
              className="flex size-10 items-center justify-center lg:h-8 lg:w-5"
            >
              <span className={`size-3 rounded-full transition-colors ${i === active ? "bg-[#1e2033] dark:bg-foreground" : "bg-[#d4d6dd] dark:bg-line"}`} />
            </button>
          ))}
        </div>
      </div>

      {/* Phones: the texts share one cell and only the active one shows, following the swipe above. */}
      <div className="grid lg:flex lg:flex-col lg:gap-6">
        {features.map((feature, i) => {
          const isActive = i === active;
          return (
            <button
              key={feature.title}
              type="button"
              onClick={() => goTo(i)}
              className={`flex flex-col rounded-2xl border text-left transition-all max-lg:[grid-area:1/1] lg:min-h-[157px] lg:justify-center ${
                isActive
                  ? "border-border bg-card p-4 sm:p-6 lg:-mb-1 lg:min-h-[165px] lg:border-surface-dark dark:lg:border-line lg:bg-secondary lg:px-[26px]"
                  : "border-border bg-card p-4 max-lg:invisible sm:p-6 lg:mx-[14px] hover:border-[#c8cad0] dark:hover:border-line"
              }`}
            >
              <h3 className="text-[16px] leading-5 font-semibold sm:text-[20px] sm:leading-6 text-foreground">{feature.title}</h3>
              <p className="mt-2 text-[13px] leading-5 sm:text-[16px] sm:leading-[25px] text-muted-foreground">{feature.description}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
