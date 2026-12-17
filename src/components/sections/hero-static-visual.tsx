export function HeroStaticVisual() {
  return (
    <div
      className="order-1 lg:order-2 relative"
      style={{ perspective: "none" }}
      aria-hidden="true"
      role="presentation"
      data-testid="hero-static-visual"
    >
      <div
        className="hero-dashboard relative"
        style={{ transformStyle: "flat" }}
      >
        <div
          className="relative rounded-2xl p-4 sm:p-6 overflow-hidden"
          style={{
            background:
              "linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.85))",
            border: "1px solid rgba(56, 189, 248, 0.15)",
            boxShadow:
              "0 25px 60px rgba(0, 0, 0, 0.5), 0 0 40px rgba(56, 189, 248, 0.08)",
          }}
        >
          <span className="sr-only">CodePulse Analytics</span>
          <img
            src="/images/hero-analytics-static.svg"
            alt="CodePulse Analytics dashboard preview"
            width={560}
            height={420}
            loading="eager"
            decoding="async"
            className="w-full h-auto rounded-xl select-none"
          />
        </div>
      </div>
    </div>
  );
}
