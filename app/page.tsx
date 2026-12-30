import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/ui/link";
import { Chip } from "@/components/brand/chip";
import { HeaderAuth } from "@/components/brand/header-auth";
import { Logo } from "@/components/brand/logo";
import { CtaBadges, SIGN_IN_URL } from "@/components/landing/cta-badges";
import { FeatureShowcase } from "@/components/landing/feature-showcase";
import { Pricing } from "@/components/landing/pricing";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ANNUAL_PRICE, MONTHLY_PRICE, TRIAL_DAYS } from "@/lib/pricing";
import {
  ArrowRightIcon,
  ChartUpIcon,
  DumbbellIcon,
  LaurelIcon,
  MonitorIcon,
  StarIcon,
  TelegramIcon,
  TimerIcon,
} from "@/components/landing/icons";
import { siteUrl } from "@/lib/env";
import { PRIVACY_URL, TERMS_URL } from "@/lib/routes";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const navLinks = [
  { label: "Como funciona", href: "#como-funciona" },
  { label: "Recursos", href: "#recursos" },
  { label: "Preços", href: "#precos" },
  { label: "FAQ", href: "#faq" },
];

// Background photos live in public/assets/gym/ (gym, weights, training; no people's portraits).
const chatCards = [
  {
    title: "Escreva como você fala",
    text: "Mande uma mensagem e a série entra no histórico. Nas seguintes, o contexto fica salvo.",
    height: "h-[360px] md:h-[542px]",
    photo: "/assets/gym/01.jpg",
  },
  {
    title: "O treino chega antes",
    text: "Nos seus dias de treino, você recebe a lista de exercícios com as reps e a carga de cada série.",
    height: "h-[360px] md:h-[570px]",
    photo: "/assets/gym/02.jpg",
  },
  {
    title: "Mãos ocupadas? Mande áudio",
    text: "Grave áudios entre uma série e outra. O registro é igual ao da mensagem escrita.",
    height: "h-[360px] md:h-[570px]",
    photo: "/assets/gym/03.jpg",
  },
  {
    title: "Errou? Corrija na conversa",
    text: "Mande a correção para o Iron AI. A série muda e a meta do próximo treino é recalculada.",
    height: "h-[360px] md:h-[570px]",
    photo: "/assets/gym/04.jpg",
  },
  {
    title: "Pergunte como está sua evolução",
    text: "Ele responde com seu recorde, o último treino, o 1RM estimado e quanto a carga mudou em 30 dias.",
    height: "h-[360px] md:h-[570px]",
    photo: "/assets/gym/05.jpg",
  },
  {
    title: "Todo domingo, o resumo da semana",
    text: "Séries por grupo muscular, recordes batidos e a carga total comparada com a semana anterior.",
    height: "h-[360px] md:h-[570px]",
    photo: "/assets/gym/06.jpg",
  },
];

const reasons = [
  {
    icon: <TimerIcon className="size-7 text-surface-dark dark:text-foreground" />,
    title: "Anotar leva uma mensagem",
    text: "“Supino 3x10 com 20kg” registra três séries de uma vez. Se ficar dúvida sobre o exercício, o Iron AI pergunta antes de salvar.",
  },
  {
    icon: <ChartUpIcon className="size-7" />,
    title: "Você chega sabendo a carga",
    text: "Cada série do seu treino tem uma meta de reps e quilos, calculada a partir do que você fez da última vez.",
  },
  {
    icon: <DumbbellIcon className="size-8 text-surface-dark dark:text-foreground" />,
    title: "Faltou? O rodízio espera",
    text: "Se você perdeu o treino B na quarta, ele continua sendo o próximo. A ordem A, B, C segue o último treino que você fez.",
  },
];

const conversations = [
  { initial: "R", color: "bg-[#2AABEE]", label: "Registrar série", text: "“supino reto 3x10 com 20kg, depois 2x8 com 25kg”" },
  { initial: "C", color: "bg-[#f97316]", label: "Corrigir série", text: "“errei, a última série foi 25kg e não 20kg 🙈”" },
  {
    initial: "P",
    color: "bg-[#a855f7]",
    label: "Perguntar evolução",
    text: "“como tá meu agachamento? quero ver se a carga subiu 📈”",
  },
  { initial: "E", color: "bg-[#eab308]", label: "Série extra", text: "“fiz também 3x15 de abdominal na polia com 30kg ⭐”" },
  { initial: "T", color: "bg-[#64748b]", label: "Terminar treino", text: "“terminei por hoje, manda o resumo 💪🔥”" },
];

const faqs = [
  {
    q: "Por que eu deveria registrar meus treinos?",
    a: "Para ganhar força e massa, o treino precisa ficar mais difícil com o tempo, com mais reps ou mais carga. Isso depende de saber o que você fez da última vez, e é difícil lembrar de cabeça as reps e os quilos de cada série de cinco ou seis exercícios. Com o registro, você compara com o treino anterior e enxerga onde a carga parou de subir.",
  },
  {
    q: "Como funciona a progressão de carga?",
    a: "Primeiro você aumenta as reps, depois os quilos. Se hoje você bateu a meta de 10 reps com 20 kg, no próximo treino a meta é 11. Ao fazer 12, a carga sobe para 22,5 kg e a meta volta para 6 reps. O Iron AI faz essa conta para cada série. O aumento padrão é de 2,5 kg, e você pode mudar esse valor em Configurações.",
  },
  {
    q: "E se eu não bater a meta?",
    a: "A meta continua a mesma no próximo treino, e você tenta de novo. O histórico guarda o que você fez de verdade, inclusive nos dias ruins.",
  },
  {
    q: "Por que a meta vai de 6 a 12 repetições?",
    a: "É uma faixa muito usada em treinos para ganhar massa, com carga alta o bastante para desafiar e reps suficientes para progredir aos poucos antes de aumentar o peso. Outras faixas também dão resultado, mas as metas automáticas do Iron AI trabalham com essa.",
  },
  {
    q: "Como sei se estou evoluindo?",
    a: "Pergunte “como tá meu supino?” no Telegram. Você recebe seu recorde, o último treino e quanto a carga mudou em 30 dias. Se o exercício ficar três treinos seguidos sem recorde, a resposta avisa. No site, o gráfico mostra a carga e as reps de cada treino.",
  },
  {
    q: "O que é 1RM estimado?",
    a: "É o peso que você provavelmente conseguiria levantar em uma única repetição, calculado a partir das reps e da carga das suas séries. Serve para comparar séries diferentes, como 10 reps com 20 kg e 6 reps com 25 kg, sem você precisar testar a carga máxima. É uma estimativa e pode variar de pessoa para pessoa.",
  },
  {
    q: "O Iron AI monta o treino para mim?",
    a: "Não. Você traz o seu treino, próprio ou do seu treinador, e o Iron AI organiza: registra as séries, calcula as metas e avisa qual é o próximo. Para cadastrar, mande a lista de exercícios no chat ou monte pelo site.",
  },
  {
    q: "Registrar não atrapalha o treino?",
    a: "Cada série é uma mensagem curta no descanso, como “supino 10 reps 20kg”, ou um áudio de até 60 segundos. Você também pode mandar várias de uma vez, como “supino 3x10 com 20kg”. O limite é de 60 mensagens por dia e 1.000 por mês, somando texto e áudio.",
  },
  {
    q: "Quanto custa e como funciona o teste grátis?",
    a: "O plano mensal custa R$ 14,90 e o anual R$ 139,90 à vista (equivale a R$ 11,66 por mês), com os mesmos recursos. Os primeiros 14 dias são grátis nos dois, uma vez por conta. Você cadastra o cartão no início e não paga nada no dia. Se cancelar em Configurações antes do fim do teste, nada é cobrado. Se não cancelar, o plano escolhido é cobrado no cartão ao fim dos 14 dias.",
  },
];

const footerColumns = [
  {
    title: "Legal",
    links: [
      { label: "Política de privacidade", href: PRIVACY_URL },
      { label: "Termos de serviço", href: TERMS_URL },
      { label: "Exclusão de dados", href: `${PRIVACY_URL}#exclusao` },
      { label: "Como usamos IA nos seus dados", href: `${PRIVACY_URL}#ia` },
    ],
  },
  {
    title: "Produto",
    links: [
      { label: "Preços", href: "#precos" },
      { label: "FAQ", href: "#faq" },
      { label: "Contato", href: `${PRIVACY_URL}#contato` },
      { label: "Painel web", href: SIGN_IN_URL },
      { label: "Relatórios", href: "#recursos", badge: "Novo" },
    ],
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${siteUrl()}/#organization`,
      name: "Iron AI",
      url: siteUrl(),
      logo: `${siteUrl()}/assets/logo-icon-black.png`,
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl()}/#website`,
      name: "Iron AI",
      url: siteUrl(),
      inLanguage: "pt-BR",
      publisher: { "@id": `${siteUrl()}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${siteUrl()}/#app`,
      name: "Iron AI",
      description:
        "Registre seu treino no Telegram por mensagem: o Iron AI salva as séries, calcula a meta do próximo treino, envia lembretes e mostra gráficos de evolução.",
      applicationCategory: "HealthApplication",
      operatingSystem: "Web, Telegram",
      inLanguage: "pt-BR",
      url: siteUrl(),
      offers: [
        { "@type": "Offer", name: "Mensal", price: MONTHLY_PRICE.toFixed(2), priceCurrency: "BRL" },
        { "@type": "Offer", name: "Anual", price: ANNUAL_PRICE.toFixed(2), priceCurrency: "BRL" },
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: faqs.map((faq) => ({
        "@type": "Question",
        name: faq.q,
        acceptedAnswer: { "@type": "Answer", text: faq.a },
      })),
    },
  ],
};

/**
 * Public landing page: hero, how it works, features, pricing, FAQ and footer,
 * plus the JSON-LD structured data for search engines.
 */
export default function Home() {
  return (
    <div className="bg-[linear-gradient(180deg,#ffffff_0px,#fffffc_400px,#fffff6_1500px,#fffff1_2500px,#fdfef2_3000px,#f7fbf7_4000px,#f4fafa_4500px,#f0f8fe_5200px)] dark:bg-background dark:bg-none text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/60 dark:bg-background/70 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-16 max-w-[1440px] sm:h-20 items-center justify-between px-5 sm:px-6 lg:px-12 xl:grid xl:grid-cols-[1fr_auto_1fr] xl:px-20">
          <Logo />
          <nav className="hidden items-center gap-6 text-[16px] font-medium lg:flex xl:gap-[30px]">
            {navLinks.map((link) => (
              <Link key={link.label} href={link.href} className="hover:opacity-70">
                {link.label}
              </Link>
            ))}
          </nav>
          <HeaderAuth />
        </div>
      </header>

      <main>
      {/* Hero */}
      <section className="mx-auto grid max-w-[1440px] items-center gap-8 px-5 pt-5 pb-10 sm:px-6 sm:pt-8 sm:pb-16 xl:min-h-[820px] xl:grid-cols-[1fr_700px] xl:px-0 xl:pt-0 xl:pb-0 xl:pl-[clamp(40px,calc(50vw_-_615px),105px)]">
        <div className="xl:-mt-[166px]">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#e3e3e3] bg-white dark:border-border dark:bg-card py-1 pr-3 pl-2">
            <div className="flex -space-x-2">
              {[
                ["💪", "bg-[#fde68a]"],
                ["🏋️", "bg-[#bfdbfe]"],
                ["🔥", "bg-[#fecaca]"],
              ].map(([emoji, bg]) => (
                <span key={emoji} className={`flex size-7 items-center justify-center rounded-full border-2 border-white text-[13px] sm:size-[34px] sm:text-[16px] dark:border-card ${bg}`}>
                  {emoji}
                </span>
              ))}
            </div>
            <span className="text-[12px] font-medium sm:text-[14px]">
              Seu diário de treino no Telegram <StarIcon className="-mt-1 inline size-4" />
            </span>
          </div>
          <h1 className="mt-4 text-[34px] leading-[40px] font-medium sm:text-[52px] sm:leading-[65px]">
            {/* Fixed line breaks only on desktop; on narrow screens they left single words stranded on a line. */}
            <span className="font-bold">Registre seu treino</span>{" "}
            <br className="hidden sm:inline" />
            e saiba a carga do próximo
          </h1>
          <p className="mt-4 max-w-[520px] text-[15px] leading-[22px] sm:text-[16px] sm:leading-6 text-muted-foreground">
            Mande uma mensagem de texto ou áudio entre uma série e outra. O Iron AI anota e, no
            próximo treino, diz quantas reps e quantos quilos fazer.
          </p>
          <CtaBadges signIn className="mt-5 xl:mt-4" />
        </div>

        {/* One set of images for every breakpoint (mobile layout first, lg: overrides), so each screenshot downloads
            once. Only the first one is preloaded: it is the hero's largest image and the likely LCP on mobile. */}
        <div className="relative -mx-5 aspect-[1/1] overflow-x-clip sm:mx-auto sm:w-full sm:max-w-[560px] xl:mx-0 xl:aspect-auto xl:h-[640px] xl:max-w-none xl:overflow-x-visible">
          <Image
            src="/assets/image-01.png"
            alt="Conversa no Telegram em que o Iron AI registra três séries de agachamento e mostra o próximo exercício"
            width={703}
            height={1440}
            preload
            sizes="(min-width: 1280px) 311px, (min-width: 640px) 258px, 46vw"
            className="absolute top-8 left-[5%] w-[46%] -rotate-[3deg] drop-shadow-[0_20px_30px_rgba(0,0,0,0.18)] xl:top-[5px] xl:-left-3 xl:w-[311px]"
          />
          <svg
            viewBox="0 0 130 90"
            className="absolute top-[150px] left-[41%] z-10 hidden text-foreground xl:top-[189px] xl:left-[270px] xl:block xl:w-[130px]"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M11 45C28 62 48 82 68 80 88 77 90 40 80 22 72 8 58 14 55 32 52 52 64 78 88 78 97 78 105 76 111 73" />
            <path d="M118 69l-11 1 7 9z" fill="currentColor" strokeLinejoin="round" />
          </svg>
          <Image
            src="/assets/image-02.png"
            alt="Resumo do treino enviado pelo Iron AI no Telegram, com duração, recordes e séries"
            width={703}
            height={1440}
            loading="eager"
            sizes="(min-width: 1280px) 309px, (min-width: 640px) 269px, 48vw"
            className="absolute top-2 right-[5%] w-[48%] rotate-[4deg] drop-shadow-[0_20px_30px_rgba(0,0,0,0.18)] xl:-top-[44px] xl:right-auto xl:left-[370px] xl:w-[309px]"
          />
          <Chip title="Supino reto" value="25kg" className="top-0 right-[26%] xl:top-[11px] xl:right-auto xl:left-[433px] xl:rotate-[4deg]" />
          <Chip title="Meta" value="11 reps" className="top-[70px] left-[38%] xl:top-[95px] xl:left-[367px]" />
          <Chip title="Séries" value="3" className="top-[40px] right-[3%] xl:top-[62px] xl:right-auto xl:left-[598px]" />
        </div>
      </section>

      {/* Chat cards */}
      <section id="como-funciona" className="mx-auto max-w-[1440px] scroll-mt-20 pt-8 md:px-6 lg:pt-[56px] xl:px-[96px]">
        <h2 className="px-5 text-center sm:px-6 text-[26px] leading-tight sm:text-[44px] font-medium lg:text-[48px]">
          Um parceiro de treino que anota tudo 👀
        </h2>
        {/* Phones: one row to swipe through (the columns dissolve into it). From md up: the three staggered columns. */}
        <div className="mt-6 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-6 [scrollbar-width:none] md:mt-[86px] md:grid md:grid-cols-3 md:gap-[22px] md:overflow-visible md:p-0 [&::-webkit-scrollbar]:hidden">
          {[0, 1, 2].map((col) => (
            <div key={col} className={`contents md:flex md:flex-col md:gap-[22px] ${col === 1 ? "" : "md:mt-[80px]"}`}>
              {/* Heights and stagger follow design/landing-page-example.png (1440px wide). */}
              {[col, col + 3].map((index) => ({ ...chatCards[index], index })).map((card) => (
                <article
                  key={card.title}
                  style={{ order: card.index, backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,0.35) 100%), url(${card.photo})` }}
                  className={`flex w-[82%] max-w-[340px] shrink-0 snap-start flex-col justify-end overflow-hidden rounded-card bg-[#2d2935] bg-cover bg-bottom p-4 text-white shadow-[0_4px_16px_rgba(0,0,0,0.14)] md:w-auto md:max-w-none ${card.height}`}
                >
                  <div className="rounded-2xl border border-white/30 bg-black/20 px-4 pt-3 pb-4 backdrop-blur-xl backdrop-saturate-150">
                    <span aria-hidden className="block h-4 text-[28px] leading-8 font-extrabold text-[#60a5fa]">&quot;</span>
                    <h3 className="text-[17px] leading-6 font-bold sm:text-[20px]">{card.title}</h3>
                    <p className="mt-1 text-[13px] leading-[18px] text-white/90 sm:text-[14px] sm:leading-5">{card.text}</p>
                  </div>
                </article>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* What it includes */}
      <section id="recursos" className="scroll-mt-20 pt-12 sm:pt-20 lg:pt-[238px]">
        <h2 className="mb-6 px-6 sm:mb-10 lg:mb-[62px] text-center text-[26px] leading-tight sm:text-[44px] font-medium lg:text-[48px]">
          Registre no Telegram, acompanhe no site
        </h2>
        <FeatureShowcase />
      </section>

      {/* Why choose */}
      <section id="vantagens" className="mx-auto max-w-[1440px] scroll-mt-20 px-5 pt-14 sm:px-6 sm:pt-24 lg:pt-[223px]">
        <h2 className="text-center text-[26px] leading-tight sm:text-[44px] font-medium lg:text-[48px]">
          Por que trocar a planilha pelo chat?
        </h2>
        <p className="mt-2 text-center text-[15px] text-[#333] sm:text-[18px] dark:text-muted-foreground">O celular já está na sua mão no descanso.</p>
        <div className="mx-auto mt-6 grid max-w-[1120px] gap-3 sm:mt-10 sm:gap-8 lg:mt-[79px] md:grid-cols-3">
          {reasons.map((reason) => (
            <article key={reason.title} className="rounded-card bg-card p-5 sm:rounded-4xl sm:px-8 sm:pt-8 sm:pb-10 shadow-card">
              <div className="flex size-11 items-center max-sm:[&_svg]:size-5 sm:size-16 justify-center rounded-xl bg-muted">{reason.icon}</div>
              <h3 className="mt-3 text-[16px] font-bold sm:mt-4 sm:text-[20px]">{reason.title}</h3>
              <p className="mt-1.5 text-[13px] leading-5 text-strong sm:mt-3.5 sm:text-[14px]">{reason.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Highlight */}
      <section id="progressao" className="mx-auto grid max-w-[1440px] scroll-mt-20 items-center gap-8 px-5 py-14 sm:px-6 sm:py-24 lg:pt-[230px] lg:pb-[229px] lg:grid-cols-[1fr_480px] lg:pl-[145px] lg:pr-[110px]">
        <div>
          <p className="text-[12px] font-medium tracking-[0.08em] sm:text-[14px] text-brand uppercase">Progressão de carga</p>
          <h2 className="mt-2 text-[28px] leading-[34px] font-semibold lg:mt-6 sm:text-[48px] sm:leading-[60px] text-[#1f2433] dark:text-foreground">
            Fez 12 reps?
            <br />
            A carga sobe 📈
          </h2>
          <p className="mt-3 text-[15px] text-[#475569] sm:text-[18px] lg:mt-6 dark:text-muted-foreground">Bateu a meta de 10 reps hoje, no próximo treino ela é 11. Quando você faz 12, a carga sobe 2,5 kg e a meta volta para 6. Se o aumento for grande demais para você, mude o valor em Configurações.</p>
        </div>
        <div className="flex justify-center lg:justify-end">
          <Image
            src="/assets/image-04.png"
            alt="Gráfico de carga e repetições por treino e metas de cada série no site do Iron AI"
            width={703}
            height={1440}
            className="w-[260px] max-w-full sm:w-[320px] -rotate-[4deg] lg:w-[380px] drop-shadow-[0_25px_35px_rgba(0,0,0,0.2)]"
          />
        </div>
      </section>

      {/* Conversations (dark) */}
      <section id="conversas" className="scroll-mt-20 bg-surface-dark px-5 py-14 sm:px-6 sm:py-24 dark:bg-soft lg:pt-[153px] lg:pb-[160px]">
        <h2 className="text-center text-[26px] leading-tight sm:text-[44px] font-bold text-white lg:text-[48px]">
          Pode mandar assim que ele entende
        </h2>
        <div className="mx-auto mt-6 flex max-w-[1024px] flex-wrap justify-center gap-3 sm:mt-10 sm:gap-8 lg:mt-[64px]">
          {conversations.map((item) => (
            <article
              key={item.label}
              className="w-full rounded-2xl border border-white/10 bg-[#2d2935] p-4 dark:bg-card sm:min-h-[184px] sm:p-8 shadow-[0_10px_30px_rgba(0,0,0,0.25)] sm:w-[320px]"
            >
              <div className="flex items-center gap-3 sm:gap-4">
                <span className={`flex size-8 items-center justify-center rounded-full text-[14px] sm:size-[42px] sm:text-[18px] font-bold text-white ${item.color}`}>
                  {item.initial}
                </span>
                <h3 className="text-[16px] font-medium text-white sm:text-[20px]">{item.label}</h3>
              </div>
              <p className="mt-2.5 text-[13px] leading-5 font-medium text-white/80 sm:mt-4 sm:text-[14px]">{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <Pricing />

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 bg-[linear-gradient(180deg,#f5fafa,#f7fbf8_40%,#fbfdf3)] dark:bg-background dark:bg-none px-5 pt-14 pb-8 sm:px-6 sm:pt-20 lg:pt-[134px]">
        <h2 className="text-center text-[26px] leading-tight sm:text-[44px] font-medium text-surface-dark dark:text-foreground lg:text-[48px]">Perguntas frequentes</h2>
        <p className="mt-2 text-center text-[15px] text-[#333] sm:text-[18px] dark:text-muted-foreground">Sobre progressão de carga, registro e o teste grátis.</p>
        <Accordion type="multiple" className="mx-auto mt-6 flex max-w-[768px] flex-col gap-2.5 sm:gap-3 lg:mt-[48px]">
          {faqs.map((faq) => (
            <AccordionItem key={faq.q} value={faq.q} className="rounded-card border-b-0 bg-card px-4 py-3.5 shadow-card sm:px-6 sm:py-6">
              <AccordionTrigger className="gap-6 py-0 text-[14px] leading-6 font-medium sm:text-[18px] sm:leading-7 [&>span]:rounded-full [&>span]:bg-muted">{faq.q}</AccordionTrigger>
              {/* forceMount keeps closed answers in the HTML (AccordionContent collapses them with CSS), so crawlers see what the FAQPage schema claims. */}
              <AccordionContent forceMount className="pt-3 pb-0 text-[16px] sm:pr-12 leading-6 text-muted-foreground">
                {faq.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        <div className="mt-8 flex justify-center">
          <Button variant="outline" asChild className="bg-card">
            <Link href={`${PRIVACY_URL}#contato`}>
              Falar com a gente <ArrowRightIcon className="size-4" />
            </Link>
          </Button>
        </div>
      </section>

      {/* Ratings / CTA */}
      <section className="relative overflow-hidden bg-[#f6efe8] dark:bg-soft px-5 py-14 sm:px-6 sm:py-24 lg:pt-[170px] lg:pb-[172px]">
        <div
          aria-hidden
          className="absolute inset-0 dark:hidden bg-[radial-gradient(ellipse_at_0%_40%,#e3e6e6_0%,transparent_45%),radial-gradient(ellipse_at_55%_100%,#f3e3e4_0%,transparent_55%),radial-gradient(ellipse_at_100%_15%,#fcfef2_0%,#fcfef2_30%,transparent_60%),radial-gradient(ellipse_at_40%_0%,#f7f0e5_0%,transparent_55%)]"
        />
        <div className="relative mx-auto flex max-w-[780px] lg:max-w-[920px] items-center justify-between">
          <LaurelIcon className="relative -top-[40px] hidden shrink-0 h-[122px] w-[44px] text-[#3b3842] md:block dark:text-faint" />
          <div className="flex flex-col items-center text-center">
            <div className="flex gap-1.5">
              {Array.from({ length: 5 }, (_, i) => (
                <StarIcon key={i} className="size-8 sm:size-11" />
              ))}
            </div>
            <h2 className="mt-1 max-w-[680px] text-[28px] leading-[34px] font-bold sm:text-[48px] sm:leading-[48px] text-surface-dark dark:text-foreground">
              Registre seu próximo treino pelo Telegram
            </h2>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[14px] sm:mt-6 sm:gap-x-4 sm:text-[18px] text-strong">
              <span className="flex items-center gap-2">
                <TelegramIcon className="size-5 text-[#3b3842] sm:size-6 dark:text-strong" /> Conversa no chat
              </span>
              <span className="size-1 rounded-full bg-faint" />
              <span className="flex items-center gap-2">
                <MonitorIcon className="size-5 text-[#3b3842] sm:size-6 dark:text-strong" /> Painel web
              </span>
            </div>
            <CtaBadges size="sm" className="mt-6 justify-center sm:mt-11" />
          </div>
          <LaurelIcon className="relative -top-[40px] hidden shrink-0 h-[122px] w-[44px] -scale-x-100 text-[#3b3842] md:block dark:text-faint" />
        </div>
      </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#fefff0] dark:bg-background">
        <div className="mx-auto grid max-w-[1280px] gap-7 px-5 pt-7 pb-4 sm:gap-10 sm:px-6 md:grid-cols-3 lg:px-4">
          <div>
            <Logo className="sm:[&_img:first-child]:h-[37px] sm:[&_img:last-child]:h-[29px]" />
            <p className="mt-4 text-[13px] text-strong sm:mt-6 sm:text-[14px]">Comece com {TRIAL_DAYS} dias de teste grátis. Depois, a partir de R$ 14,90 por mês.</p>
            <CtaBadges size="sm" className="mt-4" />
          </div>
          {footerColumns.map((column) => (
            <div key={column.title}>
              <h3 className="text-[14px] font-semibold sm:text-[16px]">{column.title}</h3>
              <ul className="mt-3 flex flex-col gap-2.5 sm:mt-5 sm:gap-[11px]">
                {column.links.map((link) => (
                  <li key={link.label} className="flex items-center gap-2">
                    <Link href={link.href} className="text-[13px] text-strong hover:text-primary sm:text-[14px]">
                      {link.label}
                    </Link>
                    {"badge" in link && (
                      <span className="rounded-full bg-surface-dark px-2 py-0.5 text-[11px] font-semibold text-white">{link.badge}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {/* Social links go here (and into the Organization `sameAs` above) once the profiles exist. */}
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 border-t border-[#e6e6dc] dark:border-border px-5 py-3 sm:px-6 lg:px-4">
          <p className="text-[12px] text-strong sm:text-[14px]">© Copyright 2026, Iron AI. Todos os direitos reservados</p>
        </div>
      </footer>
    </div>
  );
}
