import { useAuthActions } from "@convex-dev/auth/react";
import { m } from "framer-motion";
import { ArrowRight, BarChart3, CalendarDays, Camera, CloudOff, Coins, Gauge, MapPin, ScanLine, Smartphone, TrendingDown, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Logo } from "@/components/shell/Logo";
import { Chip, type Tone } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/format";

declare global {
  interface Window {
    /** Test-only sign-in hook, set in dev and VITE_E2E_AUTH builds. */
    __e2eSignIn?: (params: Record<string, string>) => Promise<void>;
  }
}

const features = [
  { tone: "teal" as Tone, icon: Camera, title: "Two photos, done", body: "Photograph the fuel bill and the odometer. Unfuel reads the amount, the litres, the date and the reading for you." },
  { tone: "emerald" as Tone, icon: Gauge, title: "Your real mileage", body: "Exact between full tanks, and a fair estimate if you fill by amount. From your second fill-up on." },
  { tone: "amber" as Tone, icon: Wallet, title: "Cost per kilometre", body: "What every kilometre costs you, what you spend a month, and how the price of fuel is moving." },
  { tone: "rose" as Tone, icon: TrendingDown, title: "Knows when it dips", body: "A drop in mileage is flagged with the date it began, so you can check tyres, filter or service before it costs more." },
  { tone: "sky" as Tone, icon: MapPin, title: "Remembers the station", body: "Each fill-up is tied to the real fuel station. See which one gives you better mileage and a better price." },
  { tone: "violet" as Tone, icon: CloudOff, title: "Works with no signal", body: "Take the photos at the pump with no network. They are kept on your phone and read as soon as you are back online." },
  { tone: "teal" as Tone, icon: BarChart3, title: "Charts that mean something", body: "Mileage, cost, price, spend and distance over time, for each vehicle you own." },
  { tone: "sky" as Tone, icon: Smartphone, title: "Installs like an app", body: "Add it to your home screen on Android or iPhone. Opens full screen, starts fast, nothing to download from a store." },
  { tone: "amber" as Tone, icon: ScanLine, title: "Typing always works", body: "Every field can be typed or corrected by hand. Your log is yours: export it as a spreadsheet any time." },
];

const steps = [
  { n: "1", title: "Sign in", body: "With your Google account. No forms, no vehicle setup first." },
  { n: "2", title: "Add two photos", body: "The bill (or the pump's display) and the odometer, in any order." },
  { n: "3", title: "Read the numbers", body: "From the second fill-up: your mileage and what each kilometre costs." },
];

function useGoogle() {
  const { signIn } = useAuthActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The e2e suite cannot drive Google's sign-in, so it calls this instead; it reaches the Password
  // provider in convex/auth.ts, which exists only on a local deployment with E2E_AUTH=1. Production
  // builds compile this out.
  useEffect(() => {
    if (!import.meta.env.DEV && !import.meta.env.VITE_E2E_AUTH) return;
    window.__e2eSignIn = (params) => signIn("password", params).then(() => undefined);
  }, [signIn]);
  const go = () => {
    setBusy(true);
    setError(null);
    signIn("google", { redirectTo: "/" }).catch((e) => { setError(errorText(e)); setBusy(false); });
  };
  return { go, busy, error };
}

export default function Landing() {
  const { go, busy, error } = useGoogle();
  useEffect(() => { document.title = "Unfuel: know what your vehicle really costs to run"; }, []);
  const cta = (label: string) => (
    <Button size="lg" className="group bg-brand h-12 px-6 text-base text-white shadow-[0_10px_24px_-8px_var(--brand-b)] hover:brightness-110" onClick={go} disabled={busy}>{busy ? "Opening Google…" : label} <ArrowRight className="transition-transform group-hover:translate-x-0.5" /></Button>
  );
  return (
    <div className="app-glow min-h-dvh overflow-x-clip bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-5">
        <Logo size={28} />
        <Button variant="outline" onClick={go} disabled={busy}>Sign in</Button>
      </header>
      <main className="mx-auto max-w-5xl px-5">
        <section className="py-12 sm:py-20">
          <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
            <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Know what your vehicle <span className="text-brand">really costs</span> to run.</h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Photograph the fuel bill and the odometer. Unfuel works out your mileage, your cost per kilometre and where the money goes. Free, no ads.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">{cta("Continue with Google")}</div>
            {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
          </m.div>
          {/* what the home screen shows after a second fill-up */}
          <m.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15 }} className="mt-12 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3" aria-label="An example of what Unfuel shows">
            {([["Mileage", "43.5 km/l", "last five fill-ups", Gauge, "teal"], ["Cost per km", "₹2.44", "at ₹106 a litre", Coins, "amber"], ["This month", "₹3,200", "three fill-ups", CalendarDays, "violet"]] as const).map(([label, value, sub, icon, tone], i) => (
              <div key={label} className={`float-slow tone-wash tone-${tone} rounded-xl bg-card p-4 shadow-card`} style={{ animationDelay: `${i * -2.3}s` }}>
                <div className="flex items-center gap-2"><Chip icon={icon} tone={tone} className="size-7" /><div className="text-xs text-muted-foreground">{label}</div></div>
                <div className="mt-2 text-2xl font-semibold tabular tracking-tight">{value}</div>
                <div className="text-xs text-muted-foreground">{sub}</div>
              </div>
            ))}
          </m.div>
        </section>

        <section aria-labelledby="how" className="border-t py-12">
          <h2 id="how" className="text-2xl font-semibold tracking-tight">How it works</h2>
          <ol className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {steps.map((s) => (
              <li key={s.n} className="flex gap-3">
                <span className="bg-brand flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold">{s.n}</span>
                <div className="min-w-0">
                  <div className="font-medium">{s.title}</div>
                  <p className="mt-0.5 text-sm text-muted-foreground">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="features" className="border-t py-12">
          <h2 id="features" className="text-2xl font-semibold tracking-tight">What you get</h2>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f, i) => (
              <m.div key={f.title} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 3) * 0.05 }} className="lift min-w-0 rounded-xl bg-card p-5 shadow-card">
                <Chip icon={f.icon} tone={f.tone} className="mb-3 size-9" />
                <h3 className="font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
              </m.div>
            ))}
          </div>
        </section>

        <section className="pb-12">
          <div className="bg-brand rounded-3xl px-6 py-12 text-center shadow-[0_24px_48px_-24px_var(--brand-b)]">
            <h2 className="text-2xl font-semibold tracking-tight">Your next fill-up is the first entry.</h2>
            <p className="mx-auto mt-2 max-w-md text-white/85">It takes two photos and about a minute.</p>
            <div className="mt-6 flex justify-center">
              <Button size="lg" className="group h-12 bg-white px-6 text-base text-[oklch(0.35_0.08_200)] hover:bg-white/90" onClick={go} disabled={busy}>{busy ? "Opening Google…" : "Start with Google"} <ArrowRight className="transition-transform group-hover:translate-x-0.5" /></Button>
            </div>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-10 text-xs text-muted-foreground">
        <span>Unfuel is free. Your data is yours: export it or delete it any time.</span>
        <Link to="/privacy" className="hover:underline">Privacy</Link>
      </footer>
    </div>
  );
}
