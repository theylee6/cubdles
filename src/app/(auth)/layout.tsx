import Link from "next/link";
import { BdMascot, Wordmark } from "@/components/brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" aria-label="Cubdles home" className="w-fit rounded-lg">
          <Wordmark />
        </Link>
        <main
          id="main"
          className="flex flex-1 items-center justify-center py-10"
        >
          <div className="w-full max-w-md">{children}</div>
        </main>
        <p className="text-center text-xs text-mocha">
          Cubdles is for adults 18 and over.
        </p>
      </div>
      <div
        aria-hidden
        className="relative hidden flex-col items-center justify-end overflow-hidden bg-night px-12 pt-12 text-cream-text lg:flex"
      >
        <div className="pointer-events-none absolute bottom-0 left-1/2 h-80 w-[36rem] -translate-x-1/2 rounded-full bg-amber/35 blur-[100px]" />
        <p className="relative mb-auto mt-[18vh] max-w-sm text-center font-display text-4xl font-light leading-tight">
          Say how you like to be close.{" "}
          <span className="text-amber">Meet people who feel the same.</span>
        </p>
        <BdMascot className="relative w-[26rem] max-w-full text-cream-text" />
      </div>
    </div>
  );
}
