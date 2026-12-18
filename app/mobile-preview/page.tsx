export default function MobilePreviewPage() {
  return (
    <main className="min-h-screen bg-[#171717] px-6 py-8 text-white">
      <div className="mx-auto max-w-[560px]">
        <div className="mb-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-red-400">Redline HQ</p>
          <h1 className="mt-2 text-2xl font-bold">Mobile Preview</h1>
          <p className="mt-2 text-sm text-neutral-400">A live, interactive view of the mobile Command Center.</p>
        </div>
        <div className="mx-auto w-full max-w-[410px] rounded-[38px] border-[8px] border-[#080808] bg-black p-[5px] shadow-[0_25px_80px_rgba(0,0,0,.65)]">
          <div className="overflow-hidden rounded-[27px] bg-black">
            <div className="flex h-7 items-center justify-center bg-black"><div className="h-1.5 w-20 rounded-full bg-[#292929]" /></div>
            <iframe title="Redline HQ mobile Command Center" src="/mobile" className="block h-[780px] w-full border-0 bg-black" allow="clipboard-read; clipboard-write" />
          </div>
        </div>
        <p className="mt-5 text-center text-xs text-neutral-500">Sign in through the mobile view if prompted. Your preview login is shared with the embedded app.</p>
      </div>
    </main>
  );
}
