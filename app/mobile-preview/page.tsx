export default function MobilePreviewPage() {
  return (
    <main className="min-h-screen bg-[#090a0b] px-5 py-8 text-white">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-red-400">Redline HQ · Preview</p>
            <h1 className="mt-2 text-2xl font-bold">Mobile Command Center</h1>
            <p className="mt-1 text-sm text-neutral-400">This is the actual mobile page displayed at a phone-sized viewport.</p>
          </div>
          <a href="/mobile" target="_blank" rel="noreferrer" className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:border-red-500/50">
            Open mobile page in a new tab
          </a>
        </div>

        <div className="flex justify-center">
          <div className="rounded-[42px] border border-neutral-600 bg-[#171717] p-[10px] shadow-[0_30px_90px_rgba(0,0,0,.6)]">
            <div className="relative overflow-hidden rounded-[32px] border border-black bg-black" style={{ width: 390, height: 844 }}>
              <div className="pointer-events-none absolute left-1/2 top-2 z-20 h-6 w-28 -translate-x-1/2 rounded-full bg-black" />
              <iframe
                title="Redline HQ actual mobile page"
                src="/mobile"
                className="h-full w-full border-0 bg-black"
                style={{ width: 390, height: 844 }}
              />
            </div>
          </div>
        </div>
        <p className="mt-5 text-center text-xs text-neutral-500">Scroll inside the phone screen to review the full mobile page.</p>
      </div>
    </main>
  );
}
