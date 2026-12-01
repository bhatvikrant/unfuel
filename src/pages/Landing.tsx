import { useAuthActions } from "@convex-dev/auth/react";
import { ArrowRight } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { Logo } from "@/components/shell/Logo";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/format";

declare global {
  interface Window {
    /** Test-only sign-in hook, set in dev and VITE_E2E_AUTH builds. */
    __e2eSignIn?: (params: Record<string, string>) => Promise<void>;
  }
}

const features = [
  { title: "Two photos, done", body: "Photograph the fuel bill and the odometer. UnFuel reads the amount, the litres, the date and the reading for you." },
  { title: "Your real mileage", body: "Exact between full tanks, and a fair estimate if you fill by amount. From your second fill-up on." },
  { title: "Cost per kilometre", body: "What every kilometre costs you, what you spend a month, and how the price of fuel is moving." },
  { title: "Knows when it dips", body: "A drop in mileage is flagged with the date it began, so you can check tyres, filter or service before it costs more." },
  { title: "Remembers the station", body: "Each fill-up is tied to the real fuel station. See which one gives you better mileage and a better price." },
  { title: "Works with no signal", body: "Take the photos at the pump with no network. They are kept on your phone and read as soon as you are back online." },
  { title: "Charts that mean something", body: "Mileage, cost, price, spend and distance over time, for each vehicle you own." },
  { title: "Installs like an app", body: "Add it to your home screen on Android or iPhone. Opens full screen, starts fast, nothing to download from a store." },
  { title: "Typing always works", body: "Every field can be typed or corrected by hand. Your log is yours: export it as a spreadsheet any time." },
];

/** A part of the page's one entrance: `i` is its place in reading order (index.css, .enter). */
const at = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * What the product does, shown rather than described: a bill and an odometer as they are
 * photographed, what is read from them, and the two figures that follow. The figures agree with
 * each other (410 km on 9.43 L, ₹1,000). The photos keep their own colours in both themes, as
 * photos do. One picture to a screen reader, which is told what it shows.
 */
function Example() {
  const read = [["Amount", "₹1,000"], ["Fuel", "9.43 L"], ["Odometer", "12,453 km"], ["Station", "Indian Oil"]];
  return (
    <figure role="img" aria-label="An example: a photo of a fuel bill for ₹1,000 and 9.43 litres, and one of an odometer at 12,453 km. From them UnFuel shows a mileage of 43.5 km/l and a cost of ₹2.44 per km." className="enter pointer-events-none rounded-2xl bg-card p-2 shadow-pop select-none" style={at(3)}>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex h-44 flex-col justify-center rounded-lg bg-[#f3f0e8] px-4 font-mono text-[10px] leading-[1.7] text-[#2b2924] outline-1 -outline-offset-1 outline-black/10">
          <div className="font-semibold tracking-wide">INDIAN OIL</div>
          <div>Sai Service Station</div>
          <div className="my-1.5 border-t border-dashed border-[#2b2924]/30" />
          <div className="flex justify-between"><span>Petrol</span><span>9.43 L</span></div>
          <div className="flex justify-between"><span>Rate</span><span>106.04</span></div>
          <div className="my-1.5 border-t border-dashed border-[#2b2924]/30" />
          <div className="flex justify-between font-semibold"><span>Amount</span><span>1,000.00</span></div>
          <div className="flex justify-between text-[#2b2924]/60"><span>28 Nov</span><span>14:32</span></div>
        </div>
        <div className="flex h-44 flex-col items-center justify-center gap-2 rounded-lg bg-[#141311] outline-1 -outline-offset-1 outline-white/10">
          {/* each digit is a strip of 0 to 9 that rolls up to its number; the tenths wheel is amber, as on a dashboard */}
          <div className="flex gap-0.5 text-[19px] font-medium text-[#f1f0ed] tabular sm:text-[22px]">
            {[0, 1, 2, 4, 5, 3, 7].map((d, n) => (
              <span key={n} className={n === 6 ? "h-9 w-[18px] overflow-hidden rounded-[4px] bg-[#f79133] text-[#141311] sm:h-10 sm:w-[22px]" : "h-9 w-[18px] overflow-hidden rounded-[4px] bg-white/8 sm:h-10 sm:w-[22px]"}>
                <span className="odo-digit flex flex-col" style={{ "--d": d, "--n": n } as CSSProperties}>
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => <span key={x} className="flex h-9 items-center justify-center sm:h-10">{x}</span>)}
                </span>
              </span>
            ))}
          </div>
          <div className="text-[10px] tracking-[0.2em] text-white/45">ODO · KM</div>
        </div>
      </div>
      <dl className="grid grid-cols-4 gap-2 px-2 pt-4 pb-3">
        {read.map(([label, value], n) => (
          <div key={label} className="enter min-w-0" style={at(6 + n)}>
            <dt className="text-[11px] text-muted-foreground">{label}</dt>
            <dd className="truncate text-[13px] font-medium tabular">{value}</dd>
          </div>
        ))}
      </dl>
      <dl className="enter grid grid-cols-2 divide-x border-t" style={at(11)}>
        {[["Mileage", "43.5", " km/l"], ["Cost per km", "₹2.44", "/km"]].map(([label, figure, unit]) => (
          <div key={label} className="px-2 pt-4 pb-3 last:pl-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-[28px] leading-8 font-semibold tabular tracking-tight">{figure}<span className="text-sm font-medium tracking-normal text-muted-foreground">{unit}</span></dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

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
  useEffect(() => { document.title = "UnFuel: know what your vehicle really costs to run"; }, []);
  const cta = (label: string) => (
    <Button size="lg" className="h-11 gap-2 pr-4 pl-5 text-[15px]" onClick={go} disabled={busy}>{busy ? "Opening Google…" : label} <ArrowRight className="size-4" /></Button>
  );
  return (
    <div className="safe-x min-h-dvh overflow-x-clip bg-background">
      <header className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-5">
        <Logo />
        <Button variant="ghost" onClick={go} disabled={busy}>Sign in</Button>
      </header>
      <main className="mx-auto max-w-5xl px-5">
        <section className="grid items-center gap-12 py-12 sm:py-20 lg:grid-cols-[1fr_26rem] lg:gap-16 lg:py-24">
          <div className="min-w-0">
            <h1 className="enter max-w-xl text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.035em] sm:text-6xl sm:leading-[1.02]">Know what your vehicle really costs to run.</h1>
            <p className="enter mt-5 max-w-md text-lg leading-relaxed text-muted-foreground" style={at(1)}>
              Photograph the fuel bill and the odometer. UnFuel reads them and works out your mileage, your cost per kilometre and where the money goes.
            </p>
            <div className="enter mt-8 flex flex-wrap items-center gap-x-4 gap-y-3" style={at(2)}>
              {cta("Continue with Google")}
              <span className="text-sm text-muted-foreground">Free, no ads.</span>
            </div>
            {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
          </div>
          <Example />
        </section>

        <section aria-labelledby="features" className="border-t py-14 sm:py-20">
          <h2 id="features" className="text-2xl font-semibold tracking-tight">What you get</h2>
          <dl className="mt-8 grid grid-cols-1 gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="border-t py-5">
                <dt className="font-medium tracking-tight">{f.title}</dt>
                <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="border-t py-14 sm:py-20">
          <h2 className="max-w-lg text-3xl font-semibold tracking-tight sm:text-4xl">Your next fill-up is the first entry.</h2>
          <p className="mt-3 text-muted-foreground">Two photos and about a minute. No forms, no vehicle setup first.</p>
          <div className="mt-7">{cta("Start with Google")}</div>
        </section>
      </main>
      <footer className="mx-auto max-w-5xl px-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t py-8 text-xs text-muted-foreground">
          <span>UnFuel is free. Your data is yours: export it or delete it any time.</span>
          <Link to="/privacy" className="relative rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring underline-offset-4 hover:underline after:absolute after:-inset-x-2 after:-inset-y-3.5">Privacy</Link>
        </div>
      </footer>
    </div>
  );
}
