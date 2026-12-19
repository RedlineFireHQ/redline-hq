export default function MobileTabletPreviewPage() {
  return (
    <main className="min-h-screen bg-[#090a0b] px-5 py-8 text-white">
      <div className="mx-auto max-w-[1200px]">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-red-400">Redline HQ · Preview</p>
        <h1 className="mt-2 text-2xl font-bold">Tablet Landscape Preview</h1>
        <p className="mt-1 text-sm text-neutral-400">Actual mobile command page displayed at a 1024 × 768 landscape tablet viewport.</p>
        <div className="mt-6 flex justify-center overflow-x-auto pb-4">
          <div className="rounded-[34px] border border-neutral-600 bg-[#171717] p-[12px] shadow-[0_30px_90px_rgba(0,0,0,.6)]">
            <div className="relative overflow-hidden rounded-[24px] border border-black bg-black" style={{ width: 1024, height: 768 }}>
              <div className="pointer-events-none absolute left-1/2 top-2 z-20 h-3 w-20 -translate-x-1/2 rounded-full bg-black" />
              <iframe title="Redline HQ tablet landscape page" src="/mobile" className="h-full w-full border-0 bg-black" style={{ width: 1024, height: 768 }} />
            </div>
          </div>
        </div>
        <p className="mt-2 text-center text-xs text-neutral-500">Scroll inside the tablet screen to review the full page.</p>
      </div>
    </main>
  );
}
